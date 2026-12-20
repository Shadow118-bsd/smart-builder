// Implements: BR-008, BR-009, FR-005, FR-008
import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr, validateBody } from '../../../shared/http/validate.middleware.js';
import { env } from '../../../shared/infrastructure/env.js';
import { ConflictAppError, ForbiddenAppError, UnauthorizedAppError } from '../../../shared/errors/app-error.js';
import { PrismaCatalogRepository } from '../../catalog/index.js';
import { HistoryService } from '../../buildHistory/index.js';
import { CommerceService, type CartOwner } from '../application/commerce.service.js';
import { SepayAdapter, SepayWebhookPayloadSchema } from '../infrastructure/sepay.adapter.js';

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
    shippingAddress: z.string().trim().min(5).max(300),
    phone: z.string().trim().min(8).max(20),
    paymentMethod: z.enum(['COD', 'BANK_TRANSFER_SEPAY']),
    note: z.string().trim().max(300).optional(),
    selectedCartItemIds: z.array(z.string().uuid()).min(1).max(100).optional(),
  })
  .strict();

const CancelOrderSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict()
  .optional();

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

export function createCartRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const commerce = new CommerceService(prisma, catalog, catalog, history);

  router.get('/', optionalAuth, async (req, res, next) => {
    try {
      const cart = await commerce.getCart(resolveCartOwner(req));
      return sendOk(res, cart);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/upgrade', optionalAuth, validateBody(z.object({
    items: z.array(z.object({
      componentId: z.string().uuid().toLowerCase(), priceVnd: z.number().int().nonnegative(),
    }).strict()).min(1).max(3),
  }).strict()), async (req, res, next) => {
    try {
      if (!req.actor && !req.header('x-cart-session')?.trim()) {
        throw new UnauthorizedAppError('CART_SESSION_REQUIRED', 'Thiếu phiên giỏ hàng.');
      }
      return sendOk(res, await commerce.addUpgrade(resolveCartOwner(req), req.body.items));
    } catch (err) { return next(err); }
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

export function createOrdersRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const commerce = new CommerceService(prisma, catalog, catalog, history);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const orders = await commerce.listOrders(req.actor!);
      return sendOk(res, { items: orders });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', requireAuth, validateBody(CreateOrderSchema), async (req, res, next) => {
    try {
      const idempotencyKey = req.header('idempotency-key') ?? '';
      const resData = await commerce.createOrder(req.actor!.id, idempotencyKey, req.body);
      return sendOk(res, resData.order, resData.duplicate ? 200 : 201);
    } catch (err) {
      return next(err);
    }
  });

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
      const order = await commerce.getOrder(req.actor!, paramStr(req.params.id));
      if (order.orderStatus === 'CANCELLED') {
        throw new ConflictAppError('ORDER_CANCELLED', 'Đơn hàng đã bị hủy, không thể xác nhận thanh toán');
      }
      await commerce.recordPaymentIdempotent(order.id, {
        sepayTransactionId: `DEV-SIM-${order.orderCode}-${crypto.randomUUID().slice(0, 6)}`,
        amountVnd: order.totalAmountVnd,
        rawContent: `DEV SIMULATE ${order.orderCode}`,
        provider: 'DEV_SIMULATE',
      });
      const updated = await commerce.getOrder(req.actor!, order.id);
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

  router.post('/:id/cancel', requireAuth, async (req, res, next) => {
    try {
      const parsed = CancelOrderSchema.safeParse(req.body && Object.keys(req.body).length > 0 ? req.body : undefined);
      const reason = parsed.success ? parsed.data?.reason : undefined;
      const order = await commerce.cancelOrder(req.actor!, paramStr(req.params.id), reason);
      return sendOk(res, order);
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

export function createAdminOrdersRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const commerce = new CommerceService(prisma, catalog, catalog, history);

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

  return router;
}

export function createWebhooksRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);
  const sepay = new SepayAdapter();
  const commerce = new CommerceService(prisma, catalog, catalog, history, sepay);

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
