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
import {
  assertCanCancelOrder,
  assertCanConfirmDelivery,
  assertShippingMetadata,
  assertValidAdminTransition,
  type OrderStatusValue,
} from '../domain/order-lifecycle.js';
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
};

export class CommerceService {
  private readonly audit: AuditService;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly catalog: CatalogQueryPort,
    private readonly inventory: InventoryPort,
    private readonly history: BuildHistoryPort,
    private readonly sepay = new SepayAdapter(),
    audit?: AuditService,
  ) {
    this.audit = audit ?? new AuditService(prisma);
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

  // Implements: BR-008, BR-009 (ACID order creation + atomic stock reserve + initial OrderStatusHistory)
  async createOrder(
    userId: string,
    idempotencyKey: string,
    input: {
      shippingAddress: string;
      phone: string;
      paymentMethod: 'COD' | 'BANK_TRANSFER_SEPAY';
      note?: string;
      selectedCartItemIds?: string[];
    },
  ) {
    if (!idempotencyKey || idempotencyKey.trim().length < 8) {
      throw new ValidationAppError('IDEMPOTENCY_KEY_REQUIRED', 'Thiếu header Idempotency-Key hợp lệ');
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

          let totalAmountVnd = 0;
          const orderItemsData: Prisma.OrderItemCreateManyOrderInput[] = [];
          for (const [componentId, quantity] of qtyByComponent.entries()) {
            const comp = compMap.get(componentId);
            if (!comp) throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Linh kiện không tồn tại');
            totalAmountVnd += comp.priceVnd * quantity;
            orderItemsData.push({
              componentId: comp.id,
              componentNameSnapshot: comp.name,
              categorySnapshot: comp.category,
              imageUrlSnapshot: comp.imageUrl,
              quantity,
              unitPriceVnd: comp.priceVnd,
            });
          }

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
          totalAmountVnd: order.totalAmountVnd,
        },
      });

      return { duplicate: false, order: this.withSepayInfo(order) };
    } catch (err: unknown) {
      if (isPrismaUniqueError(err)) {
        const saved = await this.prisma.idempotencyKey.findUnique({ where: { key: idempotencyKey } });
        if (saved?.status === 'COMPLETED' && saved.responseJson) {
          return { duplicate: true, order: this.withSepayInfo(JSON.parse(saved.responseJson)) };
        }
        throw new ConflictAppError('DUPLICATE_IDEMPOTENCY', 'Yêu cầu đặt hàng đang được xử lý, vui lòng không bấm lặp');
      }
      throw err;
    }
  }

  async listOrders(actor: AuthActor) {
    const orders = await this.prisma.order.findMany({
      where: actor.role === 'ADMIN' ? {} : { userId: actor.id },
      include: ORDER_DETAIL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return orders.map((o) => this.withSepayInfo(o));
  }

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

  async pollPaymentStatus(actor: AuthActor, orderId: string) {
    const order = await this.getOrder(actor, orderId);
    if (order.paymentStatus === 'PAID' || order.paymentMethod !== 'BANK_TRANSFER_SEPAY') {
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
    transferAmount: number;
    referenceCode?: string;
  }) {
    const match = payload.content.toUpperCase().match(/SPCB[A-Z0-9]{8}/);
    if (!match) {
      return { matched: false, reason: 'NO_ORDER_CODE_IN_CONTENT' };
    }
    const orderCode = match[0];
    const order = await this.prisma.order.findUnique({ where: { orderCode } });
    if (!order) {
      return { matched: false, reason: 'ORDER_NOT_FOUND' };
    }
    if (order.orderStatus === 'CANCELLED') {
      return { matched: false, reason: 'ORDER_CANCELLED' };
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
  ) {
    try {
      await this.prisma.$transaction(async (tx) => {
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

        const existing =
          typeof tx.order.findUnique === 'function'
            ? await tx.order.findUnique({ where: { id: orderId } })
            : null;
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
      });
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
      return { duplicate: false };
    } catch (err: unknown) {
      if (isPrismaUniqueError(err)) {
        return { duplicate: true };
      }
      throw err;
    }
  }

  // Implements: BR-009, FR-008 (Cancel allowed in PENDING_CONFIRMATION, CONFIRMED, ASSEMBLING + Atomic stock release)
  async cancelOrder(actor: AuthActor, orderId: string, reason?: string) {
    const order = await this.getOrder(actor, orderId);
    const currentStatus = order.orderStatus as OrderStatusValue;
    assertCanCancelOrder(currentStatus);

    const cancelledOrder = await this.prisma.$transaction(async (tx) => {
      await this.inventory.releaseStock(tx, order.id);
      if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: currentStatus,
            toStatus: 'CANCELLED',
            actorId: actor.id,
            actorRole: actor.role,
            note: reason?.trim() || (actor.role === 'ADMIN' ? 'Quản trị viên hủy đơn hàng' : 'Khách hàng yêu cầu hủy đơn'),
          },
        });
      }
      const updated = await tx.order.update({
        where: { id: order.id },
        data: { orderStatus: 'CANCELLED' },
        include: ORDER_DETAIL_INCLUDE,
      });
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
        reason: reason?.trim() || null,
      },
    });

    return cancelledOrder;
  }

  // Implements: BR-009, FR-008 (Customer confirms delivery when order is SHIPPING -> DELIVERED)
  async confirmDelivery(actor: AuthActor, orderId: string) {
    const order = await this.getOrder(actor, orderId);
    const currentStatus = order.orderStatus as OrderStatusValue;
    assertCanConfirmDelivery(currentStatus);

    return this.prisma.$transaction(async (tx) => {
      if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: currentStatus,
            toStatus: 'DELIVERED',
            actorId: actor.id,
            actorRole: actor.role,
            note: 'Khách hàng xác nhận đã nhận đủ hàng',
          },
        });
      }
      const updated = await tx.order.update({
        where: { id: order.id },
        data: { orderStatus: 'DELIVERED' },
        include: ORDER_DETAIL_INCLUDE,
      });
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

    const updatedOrder = await this.prisma.$transaction(async (tx) => {
      if (input.status === 'CANCELLED') {
        await this.inventory.releaseStock(tx, order.id);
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

      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          orderStatus: input.status,
          ...(input.carrier !== undefined ? { carrier: input.carrier.trim() || null } : {}),
          ...(input.trackingCode !== undefined ? { trackingCode: input.trackingCode.trim() || null } : {}),
          ...(input.eta !== undefined ? { eta: input.eta.trim() || null } : {}),
        },
        include: ORDER_DETAIL_INCLUDE,
      });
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
      },
    });

    return updatedOrder;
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
