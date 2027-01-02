// Implements: BR-008, BR-009, FR-005, FR-008
import { Router, type Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { createRateLimiter } from '../../../shared/http/rate-limit.middleware.js';
import { paramStr, validateBody } from '../../../shared/http/validate.middleware.js';
import { env } from '../../../shared/infrastructure/env.js';
import {
  ConflictAppError,
  ForbiddenAppError,
  UnauthorizedAppError,
  ValidationAppError,
} from '../../../shared/errors/app-error.js';
import { PrismaCatalogRepository } from '../../catalog/index.js';
import { HistoryService } from '../../buildHistory/index.js';
import type { NotificationPort } from '../../notifications/contracts/index.js';
import type { VoucherPort } from '../../promotions/contracts/index.js';
import { CommerceService, type CartOwner } from '../application/commerce.service.js';
import { SepayAdapter, SepayWebhookPayloadSchema } from '../infrastructure/sepay.adapter.js';

export interface CommerceRouterDeps {
  vouchers?: VoucherPort;
  notifications?: NotificationPort;
}

const AddCartItemSchema = z
  .object({
    componentId: z.string().uuid(),
    quantity: z.number().int().positive().max(20).default(1),
  })
  .strict();

const UpdateCartQtySchema = z
  .object({
    quantity: z.number().int().min(1).max(20),
  })
  .strict();

const ExportBuildSchema = z
  .object({
    acceptUpdatedPrices: z.boolean().optional().default(false),
  })
  .strict();

const CreateOrderSchema = z
  .object({
    shippingAddress: z.string().trim().min(5, 'Địa chỉ giao hàng cần tối thiểu 5 ký tự').max(300),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+\-\s().]{8,20}$/, 'Số điện thoại không hợp lệ')
      .refine((v) => {
        const digits = v.replace(/\D/g, '').length;
        return digits >= 8 && digits <= 15;
      }, 'Số điện thoại cần từ 8 đến 15 chữ số'),
    paymentMethod: z.enum(['COD', 'BANK_TRANSFER_SEPAY']),
    note: z.string().trim().max(300).optional(),
    selectedCartItemIds: z.array(z.string().uuid()).min(1).max(100).optional(),
    voucherCode: z.string().trim().min(2).max(40).optional(),
    acceptedTerms: z.boolean().optional(),
  })
  .strict();

const ShippingPreviewSchema = z
  .object({
    subtotalVnd: z.number().int().nonnegative(),
    shippingAddress: z.string().trim().max(300).default(''),
  })
  .strict();

const CancelOrderSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, 'Vui lòng chọn hoặc nhập lý do hủy đơn (tối thiểu 3 ký tự)')
      .max(300),
  })
  .strict();

const CreateRmaSchema = z
  .object({
    type: z.enum(['RETURN_REFUND', 'WARRANTY']),
    reason: z.string().trim().min(3).max(150),
    description: z.string().trim().min(10).max(1000),
  })
  .strict();

const AdminUpdateOrderStatusSchema = z
  .object({
    status: z.enum([
      'PENDING_CONFIRMATION',
      'CONFIRMED',
      'ASSEMBLING',
      'SHIPPING',
      'DELIVERED',
      'CANCELLED',
    ]),
    carrier: z.string().trim().max(100).optional(),
    trackingCode: z.string().trim().max(100).optional(),
    eta: z.string().trim().max(100).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

const AdminConfirmRefundSchema = z
  .object({
    refundNote: z.string().trim().min(3).max(300),
  })
  .strict();

const AdminUpdateRmaSchema = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED', 'COMPLETED']),
    adminNote: z.string().trim().max(300).optional(),
  })
  .strict();

function resolveCartOwner(req: Request): CartOwner {
  const sessionToken = req.header('x-cart-session')?.trim();
  if (req.actor?.id) {
    return {
      userId: req.actor.id,
      ...(sessionToken && sessionToken !== 'guest-default-session' ? { sessionToken } : {}),
    };
  }
  if (sessionToken) return { sessionToken };
  return { sessionToken: 'guest-default-session' };
}

function buildCommerceService(prisma: PrismaClient, deps: CommerceRouterDeps = {}) {
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const sepay = new SepayAdapter();
  const commerce = new CommerceService(prisma, catalog, catalog, history, sepay, undefined, {
    vouchers: deps.vouchers,
    notifications: deps.notifications,
  });
  return { commerce, sepay };
}

export function createCartRouter(prisma: PrismaClient, deps: CommerceRouterDeps = {}) {
  const router = Router();
  const { commerce } = buildCommerceService(prisma, deps);

  router.get('/', optionalAuth, async (req, res, next) => {
    try {
      const cart = await commerce.getCart(resolveCartOwner(req));
      return sendOk(res, cart);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/items', optionalAuth, validateBody(AddCartItemSchema), async (req, res, next) => {
    try {
      const cart = await commerce.addItem(resolveCartOwner(req), req.body);
      return sendOk(res, cart);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/from-build/:buildId',
    optionalAuth,
    validateBody(ExportBuildSchema),
    async (req, res, next) => {
      try {
        const cart = await commerce.exportBuildToCart(
          resolveCartOwner(req),
          paramStr(req.params.buildId),
          req.body,
        );
        return sendOk(res, cart);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch('/items/:itemId', optionalAuth, validateBody(UpdateCartQtySchema), async (req, res, next) => {
    try {
      const cart = await commerce.updateItemQuantity(
        resolveCartOwner(req),
        paramStr(req.params.itemId),
        req.body.quantity,
      );
      return sendOk(res, cart);
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/items/:itemId', optionalAuth, async (req, res, next) => {
    try {
      const cart = await commerce.removeItem(resolveCartOwner(req), paramStr(req.params.itemId));
      return sendOk(res, cart);
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/bundles/:bundleBuildId', optionalAuth, async (req, res, next) => {
    try {
      const cart = await commerce.removeBundle(
        resolveCartOwner(req),
        paramStr(req.params.bundleBuildId),
      );
      return sendOk(res, cart);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export function createOrdersRouter(prisma: PrismaClient, deps: CommerceRouterDeps = {}) {
  const router = Router();
  const { commerce } = buildCommerceService(prisma, deps);

  const createOrderRateLimit = createRateLimiter({
    bucket: 'order-create',
    windowMs: 5 * 60_000,
    maxRequests: 15,
    message: 'Bạn đang tạo đơn quá nhanh, vui lòng thử lại sau ít phút.',
  });

  router.post('/shipping-quote', validateBody(ShippingPreviewSchema), (req, res) => {
    const quote = commerce.previewShipping(req.body.subtotalVnd, req.body.shippingAddress);
    return sendOk(res, quote);
  });

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const orders = await commerce.listOrders(req.actor!);
      return sendOk(res, { items: orders });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/',
    requireAuth,
    createOrderRateLimit,
    validateBody(CreateOrderSchema),
    async (req, res, next) => {
      try {
        const idempotencyKey = req.header('idempotency-key') ?? '';
        const resData = await commerce.createOrder(req.actor!.id, idempotencyKey, req.body);
        return sendOk(res, resData.order, resData.duplicate ? 200 : 201);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const order = await commerce.getOrder(req.actor!, paramStr(req.params.id));
      return sendOk(res, order);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/payment-status', requireAuth, async (req, res, next) => {
    try {
      const order = await commerce.pollPaymentStatus(req.actor!, paramStr(req.params.id));
      return sendOk(res, order);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/simulate-paid', requireAuth, async (req, res, next) => {
    try {
      if (env.NODE_ENV === 'production') {
        throw new ForbiddenAppError('FORBIDDEN', 'Chức năng giả lập chỉ dùng trong môi trường demo');
      }
      const order = await commerce.getOwnedOrder(req.actor!, paramStr(req.params.id));
      if (order.paymentMethod !== 'BANK_TRANSFER_SEPAY') {
        throw new ValidationAppError(
          'NOT_VIETQR_ORDER',
          'Chỉ hỗ trợ giả lập thanh toán cho đơn chuyển khoản VietQR',
        );
      }
      if (order.orderStatus === 'CANCELLED') {
        throw new ConflictAppError('ORDER_CANCELLED', 'Đơn hàng đã bị hủy, không thể xác nhận thanh toán');
      }
      if (order.paymentStatus === 'PAID') {
        return sendOk(res, order);
      }
      await commerce.recordPaymentIdempotent(order.id, {
        sepayTransactionId: `DEV-SIM-${order.orderCode}`,
        amountVnd: order.totalAmountVnd,
        rawContent: `DEV SIMULATE ${order.orderCode}`,
        provider: 'DEV_SIMULATE',
      });
      const updated = await commerce.getOwnedOrder(req.actor!, order.id);
      return sendOk(res, updated);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/confirm-delivery', requireAuth, async (req, res, next) => {
    try {
      const order = await commerce.confirmDelivery(req.actor!, paramStr(req.params.id));
      return sendOk(res, order);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/cancel', requireAuth, validateBody(CancelOrderSchema), async (req, res, next) => {
    try {
      const order = await commerce.cancelOrder(req.actor!, paramStr(req.params.id), req.body.reason);
      return sendOk(res, order);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/reorder', requireAuth, async (req, res, next) => {
    try {
      const result = await commerce.reorderToCart(req.actor!, paramStr(req.params.id));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/rma', requireAuth, async (req, res, next) => {
    try {
      const items = await commerce.listRmaForOrder(req.actor!, paramStr(req.params.id));
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/rma', requireAuth, validateBody(CreateRmaSchema), async (req, res, next) => {
    try {
      const created = await commerce.createRmaRequest(req.actor!, paramStr(req.params.id), req.body);
      return sendOk(res, created, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/confirm', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const order = await commerce.confirmOrderAdmin(paramStr(req.params.id), req.actor!);
      return sendOk(res, order);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export function createAdminOrdersRouter(prisma: PrismaClient, deps: CommerceRouterDeps = {}) {
  const router = Router();
  const { commerce } = buildCommerceService(prisma, deps);

  // Admin-only system-wide order list (separated cleanly from GET /api/orders which is strictly personal orders)
  router.get('/', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
    try {
      const items = await commerce.listAllOrdersAdmin();
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/transactions', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const limit = Number(req.query.limit) || 100;
      const items = await commerce.listAdminTransactions(limit);
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/rma', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const items = await commerce.listAdminRmaRequests(status);
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/rma/:rmaId',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(AdminUpdateRmaSchema),
    async (req, res, next) => {
      try {
        const updated = await commerce.updateRmaStatusAdmin(
          req.actor!,
          paramStr(req.params.rmaId),
          req.body,
        );
        return sendOk(res, updated);
      } catch (err) {
        return next(err);
      }
    },
  );

  // Admin-only single order detail (declared AFTER static /transactions and /rma routes)
  router.get('/:id', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const order = await commerce.getOrder(req.actor!, paramStr(req.params.id));
      return sendOk(res, order);
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/:id/status',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(AdminUpdateOrderStatusSchema),
    async (req, res, next) => {
      try {
        const order = await commerce.updateOrderStatusAdmin(
          req.actor!,
          paramStr(req.params.id),
          req.body,
        );
        return sendOk(res, order);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch(
    '/:id/refund',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(AdminConfirmRefundSchema),
    async (req, res, next) => {
      try {
        const order = await commerce.confirmRefundAdmin(
          req.actor!,
          paramStr(req.params.id),
          req.body.refundNote,
        );
        return sendOk(res, order);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}

export function createWebhooksRouter(prisma: PrismaClient, deps: CommerceRouterDeps = {}) {
  const router = Router();
  const { commerce, sepay } = buildCommerceService(prisma, deps);

  router.post('/sepay', validateBody(SepayWebhookPayloadSchema), async (req, res, next) => {
    try {
      if (!sepay.verifyWebhookApiKey(req.header('authorization'))) {
        throw new UnauthorizedAppError('INVALID_WEBHOOK_KEY', 'Khóa xác thực SePay Webhook không hợp lệ');
      }
      const result = await commerce.handleSepayWebhook(req.body);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
