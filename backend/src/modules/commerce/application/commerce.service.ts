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
import type { CatalogQueryPort, InventoryPort } from '../../catalog/contracts/index.js';
import type { BuildHistoryPort } from '../../buildHistory/contracts/index.js';
import { SepayAdapter } from '../infrastructure/sepay.adapter.js';

export interface CartOwner {
  userId?: string;
  sessionToken?: string;
}

function isPrismaUniqueError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002',
  );
}

export class CommerceService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly catalog: CatalogQueryPort,
    private readonly inventory: InventoryPort,
    private readonly history: BuildHistoryPort,
    private readonly sepay = new SepayAdapter(),
  ) {}

  private async getOrCreateCart(owner: CartOwner) {
    if (owner.userId) {
      const existing = await this.prisma.cart.findUnique({ where: { userId: owner.userId } });
      if (existing) return existing;
      return this.prisma.cart.create({ data: { userId: owner.userId } });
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
              imageUrl: part.imageUrl,
              stockQuantity: part.stockQuantity,
            }
          : null,
      };
    });

    const totalAmountVnd = enriched.reduce((sum, i) => sum + i.lineTotalVnd, 0);
    return { cartId: cart.id, items: enriched, totalAmountVnd };
  }

  // Implements: BR-011. Retrying the same selection must not increase loose quantities.
  async addUpgrade(owner: CartOwner, items: Array<{ componentId: string; priceVnd: number }>) {
    const ids = items.map(i => i.componentId);
    if (new Set(ids).size !== ids.length) throw new ValidationAppError('DUPLICATE_PART', 'Linh kiện bị trùng.');
    const parts = await this.catalog.findComponentsByIds(ids);
    const purchases = items.map(item => {
      const part = parts.find(p => p.id === item.componentId);
      if (!part?.isActive || part.priceVnd !== item.priceVnd || part.stockQuantity < 1) {
        throw new ConflictAppError('UPGRADE_CHANGED', 'Giá hoặc tồn kho đã thay đổi. Hãy tìm lại phương án.');
      }
      return part;
    });
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const cart = await this.getOrCreateCart(owner);
        await this.prisma.$transaction(async tx => {
          const rows = await tx.cartItem.findMany({ where: { cartId: cart.id, componentId: { in: ids } } });
          for (const part of purchases) {
            const matches = rows.filter(row => row.componentId === part.id);
            const loose = matches.some(row => !row.bundleBuildId);
            if (matches.reduce((sum, row) => sum + row.quantity, loose ? 0 : 1) > part.stockQuantity) {
              throw new ConflictAppError('OUT_OF_STOCK', 'Không đủ hàng cho tổng số lượng trong giỏ.');
            }
            if (!loose) await tx.cartItem.create({ data: {
              cartId: cart.id, componentId: part.id, quantity: 1, unitPriceSnapshotVnd: part.priceVnd,
            } });
          }
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        break;
      } catch (error) {
        const writeConflict = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
        if (!writeConflict && !isPrismaUniqueError(error)) throw error;
        if (attempt === 3) throw new ConflictAppError('CART_BUSY', 'Giỏ hàng vừa thay đổi. Vui lòng thử thêm lại.');
      }
    }
    return this.getCart(owner);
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
      const existing = await this.prisma.cartItem.findFirst({
        where: { cartId: cart.id, componentId: item.componentId, bundleBuildId: buildId },
      });
      if (existing) {
        await this.prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity: existing.quantity + 1, unitPriceSnapshotVnd: item.newPriceVnd },
        });
      } else {
        await this.prisma.cartItem.create({
          data: {
            cartId: cart.id,
            componentId: item.componentId,
            quantity: 1,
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

  async createOrder(
    userId: string,
    idempotencyKey: string,
    input: {
      shippingAddress: string;
      phone: string;
      paymentMethod: 'COD' | 'BANK_TRANSFER_SEPAY';
      note?: string;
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

          // Aggregate quantities by componentId so concurrent/same-part checks are exact
          const qtyByComponent = new Map<string, number>();
          for (const item of cart.items) {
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
            },
            include: { items: true },
          });

          await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
          await tx.idempotencyKey.update({
            where: { key: idempotencyKey },
            data: { status: 'COMPLETED', responseJson: JSON.stringify(createdOrder) },
          });

          return createdOrder;
        },
        { timeout: 10_000 },
      );

      return { duplicate: false, order };
    } catch (err: unknown) {
      if (isPrismaUniqueError(err)) {
        const saved = await this.prisma.idempotencyKey.findUnique({ where: { key: idempotencyKey } });
        if (saved?.status === 'COMPLETED' && saved.responseJson) {
          return { duplicate: true, order: JSON.parse(saved.responseJson) };
        }
        throw new ConflictAppError('DUPLICATE_IDEMPOTENCY', 'Yêu cầu đặt hàng đang được xử lý, vui lòng không bấm lặp');
      }
      throw err;
    }
  }

  async listOrders(actor: AuthActor) {
    return this.prisma.order.findMany({
      where: actor.role === 'ADMIN' ? {} : { userId: actor.id },
      include: { items: true, paymentTransactions: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrder(actor: AuthActor, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, paymentTransactions: true },
    });
    if (!order) throw new NotFoundAppError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');
    if (order.userId !== actor.id && actor.role !== 'ADMIN') {
      throw new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền xem đơn hàng này');
    }
    return order;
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
        await tx.order.update({
          where: { id: orderId },
          data: { paymentStatus: 'PAID' },
        });
      });
      return { duplicate: false };
    } catch (err: unknown) {
      if (isPrismaUniqueError(err)) {
        return { duplicate: true };
      }
      throw err;
    }
  }

  async cancelOrder(actor: AuthActor, orderId: string) {
    const order = await this.getOrder(actor, orderId);
    if (order.orderStatus !== 'PENDING_CONFIRMATION') {
      throw new ConflictAppError('ORDER_CANNOT_CANCEL', 'Chỉ có thể hủy đơn khi đang chờ xác nhận');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.inventory.releaseStock(tx, order.id);
      return tx.order.update({
        where: { id: order.id },
        data: { orderStatus: 'CANCELLED' },
        include: { items: true },
      });
    });
  }

  async confirmOrderAdmin(orderId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundAppError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng');
    if (order.orderStatus === 'CANCELLED') {
      throw new ConflictAppError('ORDER_CANCELLED', 'Đơn hàng đã bị hủy');
    }
    return this.prisma.order.update({
      where: { id: orderId },
      data: { orderStatus: 'CONFIRMED' },
      include: { items: true },
    });
  }
}
