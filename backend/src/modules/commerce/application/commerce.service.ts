// Implements: BR-008, BR-009, FR-005, FR-008
import crypto from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  ConflictAppError,
  ForbiddenAppError,
  NotFoundAppError,
  UnprocessableAppError,
  ValidationAppError,
} from '../../../shared/errors/app-error.js';
import type { AuthActor } from '../../../shared/http/auth.middleware.js';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
import type { CatalogQueryPort, InventoryPort } from '../../catalog/contracts/index.js';
import type { BuildHistoryPort } from '../../buildHistory/contracts/index.js';
import type { NotificationPort } from '../../notifications/contracts/index.js';
import type { VoucherPort } from '../../promotions/contracts/index.js';
import {
  CANCELLABLE_ORDER_STATUSES,
  assertCanCancelOrder,
  assertCanConfirmDelivery,
  assertShippingMetadata,
  assertValidAdminTransition,
  type OrderStatusValue,
} from '../domain/order-lifecycle.js';
import {
  assertCanConfirmRefund,
  assertCanCreateRma,
  assertValidRmaInput,
  assertValidRmaTransition,
  resolveRefundStatusOnCancel,
  type RmaStatusValue,
  type RmaTypeValue,
} from '../domain/refund-rma.policy.js';
import { calculateShippingFee } from '../domain/shipping-policy.js';
import { SepayAdapter } from '../infrastructure/sepay.adapter.js';

export interface CartOwner {
  userId?: string;
  sessionToken?: string;
}

export interface UpdateOrderStatusInput {
  status: OrderStatusValue;
  carrier?: string;
  trackingCode?: string;
  eta?: string;
  note?: string;
}

function isPrismaUniqueError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002',
  );
}

const ORDER_STATUS_VI: Record<OrderStatusValue, string> = {
  PENDING_CONFIRMATION: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  ASSEMBLING: 'Đang lắp ráp & kiểm tra',
  SHIPPING: 'Đang giao hàng',
  DELIVERED: 'Đã giao hàng',
  CANCELLED: 'Đã hủy',
};

const ORDER_DETAIL_INCLUDE = {
  items: true,
  paymentTransactions: true,
  statusHistories: {
    orderBy: { createdAt: 'asc' as const },
  },
  returnRequests: {
    orderBy: { createdAt: 'desc' as const },
  },
};

export class CommerceService {
  private readonly audit: AuditService;
  private readonly vouchers?: VoucherPort;
  private readonly notifications?: NotificationPort;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly catalog: CatalogQueryPort,
    private readonly inventory: InventoryPort,
    private readonly history: BuildHistoryPort,
    private readonly sepay = new SepayAdapter(),
    audit?: AuditService,
    extras: { vouchers?: VoucherPort; notifications?: NotificationPort } = {},
  ) {
    this.audit = audit ?? new AuditService(prisma);
    this.vouchers = extras.vouchers;
    this.notifications = extras.notifications;
  }

  previewShipping(subtotalVnd: number, shippingAddress: string) {
    return calculateShippingFee(subtotalVnd, shippingAddress);
  }

  private withSepayInfo<T extends Record<string, unknown>>(order: T) {
    return {
      ...order,
      sepayBankInfo: this.sepay.getPublicBankInfo(),
    };
  }

  private async getOrCreateCart(owner: CartOwner) {
    if (owner.userId) {
      let userCart = await this.prisma.cart.findUnique({ where: { userId: owner.userId } });
      if (!userCart) {
        userCart = await this.prisma.cart.create({ data: { userId: owner.userId } });
      }

      // Seamlessly merge guest session cart into user cart upon login
      if (owner.sessionToken && owner.sessionToken !== 'guest-default-session') {
        const guestCart = await this.prisma.cart.findUnique({
          where: { sessionToken: owner.sessionToken },
          include: { items: true },
        });
        if (guestCart && guestCart.id !== userCart.id) {
          if (guestCart.items.length > 0) {
            await this.prisma.$transaction(async (tx) => {
              const existingUserItems = await tx.cartItem.findMany({
                where: { cartId: userCart!.id },
              });
              for (const gItem of guestCart.items) {
                const match = existingUserItems.find(
                  (uItem) =>
                    uItem.componentId === gItem.componentId &&
                    (uItem.bundleBuildId ?? null) === (gItem.bundleBuildId ?? null),
                );
                if (match) {
                  await tx.cartItem.update({
                    where: { id: match.id },
                    data: {
                      quantity: Math.min(20, match.quantity + gItem.quantity),
                      unitPriceSnapshotVnd: gItem.unitPriceSnapshotVnd,
                    },
                  });
                } else {
                  await tx.cartItem.create({
                    data: {
                      cartId: userCart!.id,
                      componentId: gItem.componentId,
                      quantity: gItem.quantity,
                      bundleBuildId: gItem.bundleBuildId,
                      unitPriceSnapshotVnd: gItem.unitPriceSnapshotVnd,
                    },
                  });
                }
              }
              await tx.cartItem.deleteMany({ where: { cartId: guestCart.id } });
              await tx.cart.delete({ where: { id: guestCart.id } });
            });
          } else {
            await this.prisma.cart.delete({ where: { id: guestCart.id } }).catch(() => {});
          }
        }
      }

      return userCart;
    }
    if (owner.sessionToken) {
      const existing = await this.prisma.cart.findUnique({ where: { sessionToken: owner.sessionToken } });
      if (existing) return existing;
      return this.prisma.cart.create({ data: { sessionToken: owner.sessionToken } });
    }
    throw new ValidationAppError('CART_OWNER_REQUIRED', 'Thiếu định danh phiên giỏ hàng');
  }

  async getCart(owner: CartOwner) {
    const cart = await this.getOrCreateCart(owner);
    const items = await this.prisma.cartItem.findMany({
      where: { cartId: cart.id },
      orderBy: { createdAt: 'asc' },
    });
    const parts = await this.catalog.findComponentsByIds(items.map((i) => i.componentId));
    const partMap = new Map(parts.map((p) => [p.id, p]));

    const enriched = items.map((item) => {
      const part = partMap.get(item.componentId);
      const currentPriceVnd = part?.priceVnd ?? item.unitPriceSnapshotVnd;
      return {
        id: item.id,
        componentId: item.componentId,
        quantity: item.quantity,
        bundleBuildId: item.bundleBuildId,
        unitPriceSnapshotVnd: item.unitPriceSnapshotVnd,
        currentPriceVnd,
        lineTotalVnd: currentPriceVnd * item.quantity,
        component: part
          ? {
              id: part.id,
              name: part.name,
              brand: part.brand,
              category: part.category,
              slotGroup: part.slotGroup,
              imageUrl: part.imageUrl,
              stockQuantity: part.stockQuantity,
            }
          : null,
      };
    });

    const totalAmountVnd = enriched.reduce((sum, i) => sum + i.lineTotalVnd, 0);
    return { cartId: cart.id, items: enriched, totalAmountVnd };
  }

  async addItem(owner: CartOwner, input: { componentId: string; quantity: number }) {
    const part = await this.catalog.findComponentById(input.componentId);
    if (!part || !part.isActive) {
      throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Linh kiện không tồn tại hoặc đã ngừng kinh doanh');
    }
    if (part.stockQuantity < input.quantity) {
      throw new UnprocessableAppError('OUT_OF_STOCK', `Linh kiện "${part.name}" chỉ còn ${part.stockQuantity} sản phẩm.`);
    }

    const cart = await this.getOrCreateCart(owner);
    const existing = await this.prisma.cartItem.findFirst({
      where: { cartId: cart.id, componentId: part.id, bundleBuildId: null },
    });

    if (existing) {
      const nextQty = existing.quantity + input.quantity;
      if (part.stockQuantity < nextQty) {
        throw new UnprocessableAppError('OUT_OF_STOCK', `Linh kiện "${part.name}" không đủ số lượng trong kho.`);
      }
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQty, unitPriceSnapshotVnd: part.priceVnd },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          componentId: part.id,
          quantity: input.quantity,
          bundleBuildId: null,
          unitPriceSnapshotVnd: part.priceVnd,
        },
      });
    }

    return this.getCart(owner);
  }

  // Implements: BR-008 (3-tier build revalidate-on-export with newPriceVnd & exact quantity)
  async exportBuildToCart(
    owner: CartOwner,
    buildId: string,
    options: { acceptUpdatedPrices?: boolean } = {},
  ) {
    const reval = await this.history.revalidateBuild(buildId);
    if (reval.hasOutOfStock) {
      const outItems = reval.priceChanges.filter((p) => !p.isAvailable);
      throw new UnprocessableAppError(
        'OUT_OF_STOCK',
        'Một số linh kiện trong cấu hình này đã hết hàng hoặc ngừng kinh doanh.',
        { unavailableItems: outItems },
      );
    }

    if (reval.hasPriceChanges && !options.acceptUpdatedPrices) {
      throw new ConflictAppError(
        'PRICE_CHANGED_RECONFIRM',
        'Giá linh kiện trong kho đã thay đổi so với lúc tạo cấu hình. Vui lòng xác nhận giá mới trước khi đưa vào giỏ.',
        {
          oldTotalPriceVnd: reval.oldTotalPriceVnd,
          currentTotalPriceVnd: reval.currentTotalPriceVnd,
          totalPriceDeltaVnd: reval.totalPriceDeltaVnd,
          priceChanges: reval.priceChanges.filter((p) => p.deltaVnd !== 0),
        },
      );
    }

    const cart = await this.getOrCreateCart(owner);
    for (const item of reval.priceChanges) {
      const qtyToAdd = Math.max(1, item.quantity ?? 1);
      const existing = await this.prisma.cartItem.findFirst({
        where: { cartId: cart.id, componentId: item.componentId, bundleBuildId: buildId },
      });
      if (existing) {
        await this.prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity: existing.quantity + qtyToAdd, unitPriceSnapshotVnd: item.newPriceVnd },
        });
      } else {
        await this.prisma.cartItem.create({
          data: {
            cartId: cart.id,
            componentId: item.componentId,
            quantity: qtyToAdd,
            bundleBuildId: buildId,
            unitPriceSnapshotVnd: item.newPriceVnd,
          },
        });
      }
    }

    return this.getCart(owner);
  }

  async updateItemQuantity(owner: CartOwner, cartItemId: string, quantity: number) {
    const cart = await this.getOrCreateCart(owner);
    const existing = await this.prisma.cartItem.findFirst({
      where: { id: cartItemId, cartId: cart.id },
    });
    if (!existing) {
      throw new NotFoundAppError('CART_ITEM_NOT_FOUND', 'Không tìm thấy sản phẩm trong giỏ hàng');
    }

    const part = await this.catalog.findComponentById(existing.componentId);
    if (!part || !part.isActive) {
      throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Linh kiện không tồn tại hoặc đã ngừng kinh doanh');
    }
    if (part.stockQuantity < quantity) {
      throw new UnprocessableAppError(
        'OUT_OF_STOCK',
        `Linh kiện "${part.name}" chỉ còn ${part.stockQuantity} sản phẩm trong kho.`,
      );
    }

    await this.prisma.cartItem.update({
      where: { id: existing.id },
      data: { quantity, unitPriceSnapshotVnd: part.priceVnd },
    });

    return this.getCart(owner);
  }

  async removeItem(owner: CartOwner, cartItemId: string) {
    const cart = await this.getOrCreateCart(owner);
    await this.prisma.cartItem.deleteMany({
      where: { id: cartItemId, cartId: cart.id },
    });
    return this.getCart(owner);
  }

  async removeBundle(owner: CartOwner, bundleBuildId: string) {
    const cart = await this.getOrCreateCart(owner);
    await this.prisma.cartItem.deleteMany({
      where: { cartId: cart.id, bundleBuildId },
    });
    return this.getCart(owner);
  }

  // Implements: BR-008, BR-009 (ACID order creation + atomic stock/voucher reserve + dynamic shipping + initial OrderStatusHistory)
  async createOrder(
    userId: string,
    idempotencyKey: string,
    input: {
      shippingAddress: string;
      phone: string;
      paymentMethod: 'COD' | 'BANK_TRANSFER_SEPAY';
      note?: string;
      selectedCartItemIds?: string[];
      voucherCode?: string;
      acceptedTerms?: boolean;
    },
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length < 8) {
      throw new ValidationAppError('IDEMPOTENCY_KEY_REQUIRED', 'Thiếu header Idempotency-Key hợp lệ');
    }
    if (input.acceptedTerms === false) {
      throw new ValidationAppError(
        'TERMS_NOT_ACCEPTED',
        'Vui lòng xác nhận đồng ý với Điều khoản mua hàng & Chính sách bảo hành trước khi đặt đơn',
      );
    }

    try {
      const order = await this.prisma.$transaction(
        async (tx) => {
          await tx.idempotencyKey.create({
            data: { key: idempotencyKey, userId, status: 'IN_PROGRESS' },
          });

          const cart = await tx.cart.findUnique({
            where: { userId },
            include: { items: true },
          });
          if (!cart || cart.items.length === 0) {
            throw new UnprocessableAppError('EMPTY_CART', 'Giỏ hàng hiện đang trống');
          }

          const selectedSet =
            input.selectedCartItemIds && input.selectedCartItemIds.length > 0
              ? new Set(input.selectedCartItemIds)
              : null;
          const itemsToOrder = selectedSet
            ? cart.items.filter((item) => selectedSet.has(item.id))
            : cart.items;
          if (itemsToOrder.length === 0) {
            throw new UnprocessableAppError('EMPTY_CART', 'Vui lòng chọn ít nhất một sản phẩm để đặt hàng');
          }

          const qtyByComponent = new Map<string, number>();
          for (const item of itemsToOrder) {
            qtyByComponent.set(item.componentId, (qtyByComponent.get(item.componentId) ?? 0) + item.quantity);
          }

          const componentIds = [...qtyByComponent.keys()];
          const dbComponents = await tx.component.findMany({
            where: { id: { in: componentIds } },
          });
          const compMap = new Map(dbComponents.map((c) => [c.id, c]));

          const orderId = crypto.randomUUID();
          const orderCode = `SPCB${orderId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

          const reserveItems = componentIds.map((componentId) => ({
            componentId,
            quantity: qtyByComponent.get(componentId) ?? 1,
            componentName: compMap.get(componentId)?.name,
          }));

          await this.inventory.reserveStockAtomic(tx, orderId, reserveItems);

          let subtotalVnd = 0;
          const orderItemsData: Prisma.OrderItemCreateManyOrderInput[] = [];
          for (const [componentId, quantity] of qtyByComponent.entries()) {
            const comp = compMap.get(componentId);
            if (!comp || comp.isActive === false) {
              throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Linh kiện không tồn tại hoặc đã ngừng kinh doanh');
            }
            subtotalVnd += comp.priceVnd * quantity;
            orderItemsData.push({
              componentId: comp.id,
              componentNameSnapshot: comp.name,
              categorySnapshot: comp.category,
              imageUrlSnapshot: comp.imageUrl,
              quantity,
              unitPriceVnd: comp.priceVnd,
            });
          }

          if (subtotalVnd <= 0) {
            throw new ValidationAppError('INVALID_ORDER_TOTAL', 'Tổng giá trị đơn hàng không hợp lệ');
          }

          let discountVnd = 0;
          let appliedVoucherCode: string | null = null;
          if (input.voucherCode && input.voucherCode.trim().length > 0) {
            if (!this.vouchers) {
              throw new ValidationAppError('VOUCHER_UNAVAILABLE', 'Hệ thống mã giảm giá tạm thời chưa sẵn sàng');
            }
            const applied = await this.vouchers.reserveVoucherAtomic(tx, {
              code: input.voucherCode,
              subtotalVnd,
              userId,
              orderId,
            });
            discountVnd = applied.discountVnd;
            appliedVoucherCode = applied.code;
          }

          const shippingQuote = calculateShippingFee(subtotalVnd, input.shippingAddress);
          const shippingFeeVnd = shippingQuote.feeVnd;
          const totalAmountVnd = Math.max(0, subtotalVnd - discountVnd + shippingFeeVnd);

          const vietQrUrl =
            input.paymentMethod === 'BANK_TRANSFER_SEPAY'
              ? this.sepay.buildVietQrUrl(orderCode, totalAmountVnd)
              : null;

          const createdOrder = await tx.order.create({
            data: {
              id: orderId,
              orderCode,
              userId,
              shippingAddress: input.shippingAddress,
              phone: input.phone,
              note: input.note ?? null,
              paymentMethod: input.paymentMethod,
              paymentStatus: 'UNPAID',
              orderStatus: 'PENDING_CONFIRMATION',
              subtotalVnd,
              discountVnd,
              shippingFeeVnd,
              voucherCode: appliedVoucherCode,
              totalAmountVnd,
              vietQrUrl,
              items: {
                createMany: { data: orderItemsData },
              },
              statusHistories: {
                create: {
                  fromStatus: null,
                  toStatus: 'PENDING_CONFIRMATION',
                  actorId: userId,
                  actorRole: 'USER',
                  note:
                    input.paymentMethod === 'BANK_TRANSFER_SEPAY'
                      ? 'Khách hàng khởi tạo đơn hàng thanh toán VietQR (giữ kho 10 phút)'
                      : 'Khách hàng đặt đơn hàng thanh toán khi nhận (COD)',
                },
              },
            },
            include: ORDER_DETAIL_INCLUDE,
          });

          if (selectedSet) {
            await tx.cartItem.deleteMany({
              where: { cartId: cart.id, id: { in: itemsToOrder.map((i) => i.id) } },
            });
          } else {
            await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
          }
          await tx.idempotencyKey.update({
            where: { key: idempotencyKey },
            data: { status: 'COMPLETED', responseJson: JSON.stringify(createdOrder) },
          });

          return createdOrder;
        },
        { timeout: 10_000 },
      );

      await this.audit.record({
        actorId: userId,
        actorRole: 'USER',
        action: 'ORDER_CREATE',
        resource: `order:${order.id}`,
        result: 'SUCCESS',
        context: {
          orderCode: order.orderCode,
          paymentMethod: order.paymentMethod,
          voucherCode: order.voucherCode ?? null,
          discountVnd: order.discountVnd ?? 0,
          shippingFeeVnd: order.shippingFeeVnd ?? 0,
          totalAmountVnd: order.totalAmountVnd,
        },
      });

      await this.notifications?.notify({
        userId,
        type: 'ORDER_STATUS',
        title: `Đặt đơn ${order.orderCode} thành công`,
        message:
          order.paymentMethod === 'BANK_TRANSFER_SEPAY'
            ? `Đơn hàng trị giá ${order.totalAmountVnd.toLocaleString('vi-VN')} ₫ đang giữ kho 10 phút để chờ chuyển khoản VietQR.`
            : `Đơn hàng COD trị giá ${order.totalAmountVnd.toLocaleString('vi-VN')} ₫ đã được tiếp nhận và đang chờ xác nhận.`,
        linkPage: 'orders',
        linkId: order.id,
      });

      return { duplicate: false, order: this.withSepayInfo(order) };
    } catch (err: unknown) {
      if (isPrismaUniqueError(err)) {
        const saved = await this.prisma.idempotencyKey.findUnique({ where: { key: idempotencyKey } });
        if (saved && saved.userId && saved.userId !== userId) {
          throw new ConflictAppError(
            'IDEMPOTENCY_KEY_CONFLICT',
            'Mã yêu cầu đặt hàng đã được sử dụng, vui lòng thử lại',
          );
        }
        if (saved?.status === 'COMPLETED' && saved.responseJson) {
          return { duplicate: true, order: this.withSepayInfo(JSON.parse(saved.responseJson)) };
        }
        throw new ConflictAppError('DUPLICATE_IDEMPOTENCY', 'Yêu cầu đặt hàng đang được xử lý, vui lòng không bấm lặp');
      }
      throw err;
    }
  }

  // Strictly returns ONLY the logged-in account's personal orders (even when actor is ADMIN)
  async listOrders(actor: AuthActor) {
    const orders = await this.prisma.order.findMany({
      where: { userId: actor.id },
      include: ORDER_DETAIL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((o) => this.withSepayInfo(o));
  }

  // Admin-only system-wide order listing (invoked exclusively by GET /api/admin/orders)
  async listAllOrdersAdmin() {
    const orders = await this.prisma.order.findMany({
      include: ORDER_DETAIL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((o) => this.withSepayInfo(o));
  }

  // Read-only detail lookup: owner OR ADMIN (for Admin Order Detail / Invoice inspection)
  async getOrder(actor: AuthActor, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (!order) throw new NotFoundAppError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');
    if (order.userId !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền xem đơn hàng này');
    }
    return this.withSepayInfo(order);
  }

  // Strict owner-only lookup (NO ADMIN bypass) for buyer mutations: reorder, cancel, confirm-delivery, RMA, simulate-paid
  async getOwnedOrder(actor: AuthActor, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (!order) throw new NotFoundAppError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');
    if (order.userId !== actor.id) {
      throw new ForbiddenAppError(
        'FORBIDDEN',
        'Bạn không có quyền thực hiện thao tác này trên đơn hàng của người khác',
      );
    }
    return this.withSepayInfo(order);
  }

  async pollPaymentStatus(actor: AuthActor, orderId: string) {
    const order = await this.getOrder(actor, orderId);
    if (
      order.paymentStatus === 'PAID' ||
      order.orderStatus === 'CANCELLED' ||
      order.paymentMethod !== 'BANK_TRANSFER_SEPAY'
    ) {
      return order;
    }
    const matched = await this.sepay.findMatchingIncomingTransaction(
      order.orderCode,
      order.totalAmountVnd,
    );
    if (!matched) return order;

    await this.recordPaymentIdempotent(order.id, {
      ...matched,
      provider: 'SEPAY',
    });
    return this.getOrder(actor, orderId);
  }

  async handleSepayWebhook(payload: {
    id: string | number;
    content: string;
    code?: string | null;
    transferType?: string;
    accountNumber?: string;
    transferAmount: number;
    referenceCode?: string;
  }) {
    if (payload.transferType && payload.transferType.toLowerCase() !== 'in') {
      return { matched: false, reason: 'IGNORED_OUTGOING_TRANSFER' };
    }

    const expectedBank = this.sepay.getPublicBankInfo();
    if (
      expectedBank.accountNumber &&
      payload.accountNumber &&
      payload.accountNumber.trim() !== expectedBank.accountNumber
    ) {
      return { matched: false, reason: 'ACCOUNT_NUMBER_MISMATCH' };
    }

    const match =
      payload.content.toUpperCase().match(/SPCB[A-Z0-9]{8}/) ??
      (payload.code ? payload.code.toUpperCase().match(/SPCB[A-Z0-9]{8}/) : null);
    if (!match) {
      return { matched: false, reason: 'NO_ORDER_CODE_IN_CONTENT' };
    }
    const orderCode = match[0];
    const order = await this.prisma.order.findUnique({ where: { orderCode } });
    if (!order) {
      return { matched: false, reason: 'ORDER_NOT_FOUND' };
    }
    if (order.paymentMethod && order.paymentMethod !== 'BANK_TRANSFER_SEPAY') {
      return { matched: false, reason: 'NOT_VIETQR_ORDER' };
    }
    if (order.orderStatus === 'CANCELLED') {
      return { matched: false, reason: 'ORDER_CANCELLED' };
    }
    if (order.paymentStatus === 'PAID') {
      return { matched: true, duplicate: true, orderId: order.id };
    }
    if (Math.round(payload.transferAmount) < order.totalAmountVnd) {
      return { matched: false, reason: 'AMOUNT_LESS_THAN_ORDER_TOTAL' };
    }

    const res = await this.recordPaymentIdempotent(order.id, {
      sepayTransactionId: String(payload.id),
      amountVnd: Math.round(payload.transferAmount),
      referenceCode: payload.referenceCode,
      rawContent: payload.content,
      provider: 'SEPAY',
    });
    if (res.cancelled) {
      return { matched: false, reason: 'ORDER_CANCELLED' };
    }
    return { matched: true, duplicate: res.duplicate, orderId: order.id };
  }

  async recordPaymentIdempotent(
    orderId: string,
    txData: {
      sepayTransactionId: string;
      amountVnd: number;
      referenceCode?: string;
      rawContent: string;
      provider: 'SEPAY' | 'DEV_SIMULATE';
    },
  ): Promise<{ duplicate: boolean; cancelled?: boolean }> {
    try {
      let notifiedOrder: { userId?: string; orderCode?: string } | null = null;
      const txOutcome = await this.prisma.$transaction(async (tx) => {
        const existing =
          typeof tx.order.findUnique === 'function'
            ? await tx.order.findUnique({ where: { id: orderId } })
            : null;
        if (existing?.orderStatus === 'CANCELLED') {
          return 'CANCELLED' as const;
        }
        if (existing?.paymentStatus === 'PAID') {
          return 'ALREADY_PAID' as const;
        }
        if (existing) {
          notifiedOrder = { userId: existing.userId, orderCode: existing.orderCode };
        }

        await tx.paymentTransaction.create({
          data: {
            sepayTransactionId: txData.sepayTransactionId,
            orderId,
            amountVnd: txData.amountVnd,
            referenceCode: txData.referenceCode ?? null,
            rawContent: txData.rawContent,
            provider: txData.provider,
          },
        });

        const shouldConfirm = !existing || existing.orderStatus === 'PENDING_CONFIRMATION';

        await tx.order.update({
          where: { id: orderId },
          data: shouldConfirm
            ? { paymentStatus: 'PAID', orderStatus: 'CONFIRMED' }
            : { paymentStatus: 'PAID' },
        });

        if (shouldConfirm && tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId,
              fromStatus: 'PENDING_CONFIRMATION',
              toStatus: 'CONFIRMED',
              actorRole: 'SYSTEM',
              note:
                txData.provider === 'DEV_SIMULATE'
                  ? 'Ghi nhận thanh toán VietQR (chế độ demo) và tự động xác nhận đơn'
                  : 'Hệ thống SePay xác nhận thanh toán VietQR thành công',
            },
          });
        }
        return 'RECORDED' as const;
      });

      if (txOutcome === 'CANCELLED') {
        return { duplicate: false, cancelled: true };
      }
      if (txOutcome === 'ALREADY_PAID') {
        return { duplicate: true };
      }

      await this.audit.record({
        actorId: txData.provider === 'DEV_SIMULATE' ? 'dev:simulate' : 'webhook:sepay',
        actorRole: 'SYSTEM',
        action: 'ORDER_PAYMENT_PAID',
        resource: `order:${orderId}`,
        result: 'SUCCESS',
        context: {
          provider: txData.provider,
          amountVnd: txData.amountVnd,
          sepayTransactionId: txData.sepayTransactionId,
        },
      });

      const paidTarget = notifiedOrder as { userId?: string; orderCode?: string } | null;
      if (paidTarget?.userId) {
        await this.notifications?.notify({
          userId: paidTarget.userId,
          type: 'PAYMENT',
          title: `Đã nhận thanh toán đơn ${paidTarget.orderCode ?? ''}`.trim(),
          message: `Hệ thống đã ghi nhận ${txData.amountVnd.toLocaleString('vi-VN')} ₫ qua VietQR và tự động xác nhận đơn hàng của bạn.`,
          linkPage: 'orders',
          linkId: orderId,
        });
      }
      return { duplicate: false };
    } catch (err: unknown) {
      if (isPrismaUniqueError(err)) {
        return { duplicate: true };
      }
      throw err;
    }
  }

  // Implements: BR-009, FR-008 (Cancel allowed in PENDING_CONFIRMATION, CONFIRMED, ASSEMBLING + Atomic stock/voucher release + Refund queue)
  async cancelOrder(actor: AuthActor, orderId: string, reason?: string) {
    const trimmedReason = reason?.trim() ?? '';
    if (trimmedReason.length < 3) {
      throw new ValidationAppError(
        'CANCEL_REASON_REQUIRED',
        'Vui lòng chọn hoặc nhập lý do hủy đơn (tối thiểu 3 ký tự)',
      );
    }

    const order = await this.getOwnedOrder(actor, orderId);
    const currentStatus = order.orderStatus as OrderStatusValue;
    assertCanCancelOrder(currentStatus);

    const nextRefundStatus = resolveRefundStatusOnCancel(order.paymentStatus);
    const cancelData = {
      orderStatus: 'CANCELLED' as const,
      ...(nextRefundStatus === 'REFUND_PENDING' ? { refundStatus: 'REFUND_PENDING' as const } : {}),
    };

    const cancelledOrder = await this.prisma.$transaction(async (tx) => {
      // Atomic status claim inside transaction prevents racing with SHIPPING or duplicate cancel requests
      let updated;
      if (typeof tx.order.updateMany === 'function') {
        const claimed = await tx.order.updateMany({
          where: {
            id: order.id,
            orderStatus: { in: [...CANCELLABLE_ORDER_STATUSES] },
          },
          data: cancelData,
        });
        if (claimed.count !== 1) {
          throw new ConflictAppError(
            'ORDER_CANNOT_CANCEL',
            'Trạng thái đơn hàng vừa thay đổi và không thể hủy lúc này',
          );
        }
        await this.inventory.releaseStock(tx, order.id);
        await this.vouchers?.releaseVoucher(tx, order.id);
        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: currentStatus,
              toStatus: 'CANCELLED',
              actorId: actor.id,
              actorRole: actor.role,
              note: trimmedReason,
            },
          });
        }
        updated = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_DETAIL_INCLUDE,
        });
      } else {
        await this.inventory.releaseStock(tx, order.id);
        await this.vouchers?.releaseVoucher(tx, order.id);
        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: currentStatus,
              toStatus: 'CANCELLED',
              actorId: actor.id,
              actorRole: actor.role,
              note: trimmedReason,
            },
          });
        }
        updated = await tx.order.update({
          where: { id: order.id },
          data: cancelData,
          include: ORDER_DETAIL_INCLUDE,
        });
      }
      return this.withSepayInfo(updated);
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORDER_CANCEL',
      resource: `order:${order.id}`,
      result: 'SUCCESS',
      context: {
        fromStatus: currentStatus,
        refundStatus: nextRefundStatus,
        reason: trimmedReason,
      },
    });

    await this.notifications?.notify({
      userId: order.userId,
      type: nextRefundStatus === 'REFUND_PENDING' ? 'REFUND' : 'ORDER_STATUS',
      title: `Đơn ${order.orderCode} đã được hủy`,
      message:
        nextRefundStatus === 'REFUND_PENDING'
          ? 'Đơn hàng đã thanh toán VietQR đã được hủy và đưa vào hàng chờ hoàn tiền.'
          : 'Đơn hàng đã được hủy và hoàn trả tồn kho thành công.',
      linkPage: 'orders',
      linkId: order.id,
    });

    return cancelledOrder;
  }

  // Implements: BR-009, FR-008 (Customer confirms delivery when order is SHIPPING -> DELIVERED)
  async confirmDelivery(actor: AuthActor, orderId: string) {
    const order = await this.getOwnedOrder(actor, orderId);
    const currentStatus = order.orderStatus as OrderStatusValue;
    assertCanConfirmDelivery(currentStatus);

    const markCodPaid = order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID';

    return this.prisma.$transaction(async (tx) => {
      let updated;
      const updateData = {
        orderStatus: 'DELIVERED' as const,
        ...(markCodPaid ? { paymentStatus: 'PAID' as const } : {}),
      };

      if (typeof tx.order.updateMany === 'function') {
        const claimed = await tx.order.updateMany({
          where: { id: order.id, orderStatus: 'SHIPPING' },
          data: updateData,
        });
        if (claimed.count !== 1) {
          throw new ConflictAppError(
            'INVALID_TRANSITION',
            'Chỉ có thể xác nhận đã nhận hàng khi đơn đang ở trạng thái Đang giao hàng',
          );
        }
        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: currentStatus,
              toStatus: 'DELIVERED',
              actorId: actor.id,
              actorRole: actor.role,
              note: markCodPaid
                ? 'Khách hàng xác nhận đã nhận đủ hàng và thanh toán COD'
                : 'Khách hàng xác nhận đã nhận đủ hàng',
            },
          });
        }
        updated = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_DETAIL_INCLUDE,
        });
      } else {
        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: currentStatus,
              toStatus: 'DELIVERED',
              actorId: actor.id,
              actorRole: actor.role,
              note: markCodPaid
                ? 'Khách hàng xác nhận đã nhận đủ hàng và thanh toán COD'
                : 'Khách hàng xác nhận đã nhận đủ hàng',
            },
          });
        }
        updated = await tx.order.update({
          where: { id: order.id },
          data: updateData,
          include: ORDER_DETAIL_INCLUDE,
        });
      }
      return this.withSepayInfo(updated);
    });
  }

  // Implements: BR-009, FR-006, FR-008 (Admin 6-status transition with shipping info & atomic stock release on cancel)
  async updateOrderStatusAdmin(actor: AuthActor, orderId: string, input: UpdateOrderStatusInput) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundAppError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');

    const currentStatus = order.orderStatus as OrderStatusValue;
    assertValidAdminTransition(currentStatus, input.status);

    if (input.status === 'SHIPPING') {
      assertShippingMetadata(input);
    }

    const markCodPaid =
      input.status === 'DELIVERED' && order.paymentMethod === 'COD' && order.paymentStatus !== 'PAID';
    const nextRefundStatus =
      input.status === 'CANCELLED' ? resolveRefundStatusOnCancel(order.paymentStatus) : null;

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const updateData = {
        orderStatus: input.status,
        ...(markCodPaid ? { paymentStatus: 'PAID' as const } : {}),
        ...(nextRefundStatus === 'REFUND_PENDING' ? { refundStatus: 'REFUND_PENDING' as const } : {}),
        ...(input.carrier !== undefined ? { carrier: input.carrier.trim() || null } : {}),
        ...(input.trackingCode !== undefined ? { trackingCode: input.trackingCode.trim() || null } : {}),
        ...(input.eta !== undefined ? { eta: input.eta.trim() || null } : {}),
      };

      let updated;
      if (typeof tx.order.updateMany === 'function') {
        const claimed = await tx.order.updateMany({
          where: { id: order.id, orderStatus: currentStatus },
          data: updateData,
        });
        if (claimed.count !== 1) {
          throw new ConflictAppError(
            'INVALID_TRANSITION',
            'Trạng thái đơn hàng vừa được cập nhật bởi thao tác khác, vui lòng tải lại',
          );
        }
        if (input.status === 'CANCELLED') {
          await this.inventory.releaseStock(tx, order.id);
          await this.vouchers?.releaseVoucher(tx, order.id);
        }
        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: currentStatus,
              toStatus: input.status,
              actorId: actor.id,
              actorRole: 'ADMIN',
              note:
                input.note?.trim() ||
                (input.status === 'SHIPPING'
                  ? `Bàn giao vận chuyển ${input.carrier} (${input.trackingCode}), dự kiến ${input.eta}`
                  : `Quản trị viên cập nhật trạng thái: ${ORDER_STATUS_VI[input.status]}`),
            },
          });
        }
        updated = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: ORDER_DETAIL_INCLUDE,
        });
      } else {
        if (input.status === 'CANCELLED') {
          await this.inventory.releaseStock(tx, order.id);
          await this.vouchers?.releaseVoucher(tx, order.id);
        }

        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: currentStatus,
              toStatus: input.status,
              actorId: actor.id,
              actorRole: 'ADMIN',
              note:
                input.note?.trim() ||
                (input.status === 'SHIPPING'
                  ? `Bàn giao vận chuyển ${input.carrier} (${input.trackingCode}), dự kiến ${input.eta}`
                  : `Quản trị viên cập nhật trạng thái: ${ORDER_STATUS_VI[input.status]}`),
            },
          });
        }

        updated = await tx.order.update({
          where: { id: order.id },
          data: updateData,
          include: ORDER_DETAIL_INCLUDE,
        });
      }
      return this.withSepayInfo(updated);
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORDER_STATUS_UPDATE',
      resource: `order:${order.id}`,
      result: 'SUCCESS',
      context: {
        fromStatus: currentStatus,
        toStatus: input.status,
        carrier: input.carrier ?? null,
        refundStatus: nextRefundStatus ?? undefined,
      },
    });

    await this.notifications?.notify({
      userId: order.userId,
      type: nextRefundStatus === 'REFUND_PENDING' ? 'REFUND' : 'ORDER_STATUS',
      title: `Đơn ${order.orderCode}: ${ORDER_STATUS_VI[input.status]}`,
      message:
        input.status === 'SHIPPING'
          ? `Đơn hàng đã bàn giao cho ${input.carrier} (Mã vận đơn: ${input.trackingCode}).`
          : nextRefundStatus === 'REFUND_PENDING'
            ? 'Đơn hàng đã thanh toán của bạn bị hủy và đang được xử lý hoàn tiền.'
            : input.note?.trim() || `Trạng thái đơn hàng đã chuyển sang ${ORDER_STATUS_VI[input.status]}.`,
      linkPage: 'orders',
      linkId: order.id,
    });

    return updatedOrder;
  }

  // Admin confirms manual bank refund completed for a cancelled PAID order
  async confirmRefundAdmin(actor: AuthActor, orderId: string, refundNote: string) {
    const note = refundNote.trim();
    if (note.length < 3) {
      throw new ValidationAppError('REFUND_NOTE_REQUIRED', 'Vui lòng nhập mã giao dịch hoặc ghi chú hoàn tiền (tối thiểu 3 ký tự)');
    }

    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundAppError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');

    assertCanConfirmRefund({
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      refundStatus: order.refundStatus,
    });

    const now = new Date();
    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          refundStatus: 'REFUNDED',
          refundedAt: now,
          refundNote: note,
        },
        include: ORDER_DETAIL_INCLUDE,
      });
      if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: 'CANCELLED',
            toStatus: 'CANCELLED',
            actorId: actor.id,
            actorRole: 'ADMIN',
            note: `Đã xác nhận hoàn tiền cho khách: ${note}`,
          },
        });
      }
      return this.withSepayInfo(updated);
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORDER_REFUND_CONFIRMED',
      resource: `order:${order.id}`,
      result: 'SUCCESS',
      context: { orderCode: order.orderCode, amountVnd: order.totalAmountVnd, refundNote: note },
    });

    await this.notifications?.notify({
      userId: order.userId,
      type: 'REFUND',
      title: `Đã hoàn tiền cho đơn ${order.orderCode}`,
      message: `Khoản hoàn tiền ${order.totalAmountVnd.toLocaleString('vi-VN')} ₫ đã được xử lý (${note}).`,
      linkPage: 'orders',
      linkId: order.id,
    });

    return updatedOrder;
  }

  // Reorder available items from a previous order back into the customer's cart (strictly owner-only)
  async reorderToCart(actor: AuthActor, orderId: string) {
    const order = await this.getOwnedOrder(actor, orderId);
    const items = (order.items ?? []) as Array<{
      componentId: string;
      componentNameSnapshot: string;
      quantity: number;
    }>;

    const parts = await this.catalog.findComponentsByIds(items.map((i) => i.componentId));
    const partMap = new Map(parts.map((p) => [p.id, p]));

    const skippedItems: Array<{ componentId: string; name: string; reason: string }> = [];
    let addedCount = 0;

    for (const item of items) {
      const part = partMap.get(item.componentId);
      if (!part || !part.isActive || part.stockQuantity <= 0) {
        skippedItems.push({
          componentId: item.componentId,
          name: item.componentNameSnapshot,
          reason: !part || !part.isActive ? 'Đã ngừng kinh doanh' : 'Hiện đã hết hàng',
        });
        continue;
      }
      const addQty = Math.min(item.quantity, part.stockQuantity, 20);
      await this.addItem({ userId: actor.id }, { componentId: part.id, quantity: addQty });
      addedCount += addQty;
    }

    if (addedCount === 0) {
      throw new UnprocessableAppError(
        'REORDER_NO_AVAILABLE_ITEMS',
        'Tất cả linh kiện trong đơn hàng cũ hiện đã hết hàng hoặc ngừng kinh doanh',
        { skippedItems },
      );
    }

    const cart = await this.getCart({ userId: actor.id });
    return { cart, addedCount, skippedItems };
  }

  // --- Customer & Admin RMA (Return / Warranty) ---

  async createRmaRequest(
    actor: AuthActor,
    orderId: string,
    input: { type: RmaTypeValue; reason: string; description: string },
  ) {
    const order = await this.getOwnedOrder(actor, orderId);
    assertCanCreateRma(order.orderStatus as OrderStatusValue);
    const { reason, description } = assertValidRmaInput(input);

    const existingOpen = await this.prisma.returnRequest.findFirst({
      where: {
        orderId: order.id,
        status: { in: ['REQUESTED', 'APPROVED'] },
      },
    });
    if (existingOpen) {
      throw new ConflictAppError(
        'RMA_ALREADY_OPEN',
        'Đơn hàng này đang có một yêu cầu bảo hành/đổi trả đang được xử lý',
      );
    }

    const created = await this.prisma.returnRequest.create({
      data: {
        orderId: order.id,
        userId: order.userId,
        type: input.type,
        reason,
        description,
        status: 'REQUESTED',
      },
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'RMA_CREATE',
      resource: `rma:${created.id}`,
      result: 'SUCCESS',
      context: { orderId: order.id, orderCode: order.orderCode, type: input.type },
    });

    await this.notifications?.notify({
      userId: order.userId,
      type: 'RMA',
      title: `Đã tiếp nhận yêu cầu ${input.type === 'WARRANTY' ? 'bảo hành' : 'đổi trả'} đơn ${order.orderCode}`,
      message: 'Bộ phận kỹ thuật sẽ phản hồi yêu cầu của bạn trong vòng 24 giờ làm việc.',
      linkPage: 'orders',
      linkId: order.id,
    });

    return created;
  }

  async listRmaForOrder(actor: AuthActor, orderId: string) {
    const order = await this.getOrder(actor, orderId);
    return this.prisma.returnRequest.findMany({
      where: { orderId: order.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listAdminRmaRequests(status?: string) {
    return this.prisma.returnRequest.findMany({
      where: status && ['REQUESTED', 'APPROVED', 'REJECTED', 'COMPLETED'].includes(status)
        ? { status: status as RmaStatusValue }
        : undefined,
      include: {
        order: {
          select: {
            id: true,
            orderCode: true,
            totalAmountVnd: true,
            shippingAddress: true,
            phone: true,
            paymentMethod: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateRmaStatusAdmin(
    actor: AuthActor,
    rmaId: string,
    input: { status: RmaStatusValue; adminNote?: string },
  ) {
    const existing = await this.prisma.returnRequest.findUnique({
      where: { id: rmaId },
      include: { order: { select: { orderCode: true } } },
    });
    if (!existing) {
      throw new NotFoundAppError('RMA_NOT_FOUND', 'Không tìm thấy yêu cầu bảo hành/đổi trả');
    }

    assertValidRmaTransition(existing.status as RmaStatusValue, input.status);
    if (input.status === 'REJECTED' && (!input.adminNote || input.adminNote.trim().length < 3)) {
      throw new ValidationAppError('ADMIN_NOTE_REQUIRED', 'Vui lòng nhập lý do khi từ chối yêu cầu');
    }

    const updated = await this.prisma.returnRequest.update({
      where: { id: rmaId },
      data: {
        status: input.status,
        adminNote: input.adminNote?.trim() || existing.adminNote,
      },
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_RMA_UPDATE',
      resource: `rma:${rmaId}`,
      result: 'SUCCESS',
      context: { from: existing.status, to: input.status, orderId: existing.orderId },
    });

    const rmaLabelVi: Record<RmaStatusValue, string> = {
      REQUESTED: 'Đã tiếp nhận',
      APPROVED: 'Đã chấp thuận xử lý',
      REJECTED: 'Đã từ chối',
      COMPLETED: 'Đã hoàn tất xử lý',
    };
    await this.notifications?.notify({
      userId: existing.userId,
      type: 'RMA',
      title: `Cập nhật bảo hành/đổi trả đơn ${existing.order.orderCode}`,
      message: `Yêu cầu của bạn đã chuyển sang "${rmaLabelVi[input.status]}"${input.adminNote?.trim() ? `: ${input.adminNote.trim()}` : '.'}`,
      linkPage: 'orders',
      linkId: existing.orderId,
    });

    return updated;
  }

  // --- Admin Payment Reconciliation (SePay Transactions) ---

  async listAdminTransactions(limit = 100) {
    const safeLimit = Math.max(1, Math.min(200, limit));
    const txs = await this.prisma.paymentTransaction.findMany({
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      include: {
        order: {
          select: {
            id: true,
            orderCode: true,
            totalAmountVnd: true,
            orderStatus: true,
            paymentStatus: true,
            refundStatus: true,
            refundedAt: true,
            refundNote: true,
          },
        },
      },
    });

    return txs.map((t) => ({
      id: t.id,
      sepayTransactionId: t.sepayTransactionId,
      orderId: t.orderId,
      orderCode: t.order.orderCode,
      orderTotalVnd: t.order.totalAmountVnd,
      amountVnd: t.amountVnd,
      differenceVnd: t.amountVnd - t.order.totalAmountVnd,
      referenceCode: t.referenceCode,
      rawContent: t.rawContent,
      provider: t.provider,
      orderStatus: t.order.orderStatus,
      paymentStatus: t.order.paymentStatus,
      refundStatus: t.order.refundStatus,
      refundedAt: t.order.refundedAt,
      refundNote: t.order.refundNote,
      createdAt: t.createdAt,
    }));
  }

  // Backward-compatible shortcut for POST /api/orders/:id/confirm
  async confirmOrderAdmin(orderId: string, actor?: AuthActor) {
    const adminActor: AuthActor = actor ?? {
      id: 'admin',
      email: 'admin@smartpc.example',
      fullName: 'Admin',
      role: 'ADMIN',
    };
    return this.updateOrderStatusAdmin(adminActor, orderId, {
      status: 'CONFIRMED',
      note: 'Quản trị viên xác nhận đơn hàng',
    });
  }
}
