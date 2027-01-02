import { PrismaClient } from '@prisma/client';
import type {
  DeliveredPurchaseMatch,
  OrderVerificationPort,
  UserOrderStatsItem,
  UserOrderStatsPort,
} from '../contracts/index.js';

export class PrismaOrderQueryRepository implements OrderVerificationPort, UserOrderStatsPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findDeliveredPurchase(
    userId: string,
    componentId: string,
    preferredOrderId?: string,
  ): Promise<DeliveredPurchaseMatch | null> {
    const order = await this.prisma.order.findFirst({
      where: {
        userId,
        orderStatus: 'DELIVERED',
        ...(preferredOrderId ? { id: preferredOrderId } : {}),
        items: {
          some: { componentId },
        },
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        orderCode: true,
        updatedAt: true,
      },
    });
    if (!order) return null;
    return {
      orderId: order.id,
      orderCode: order.orderCode,
      deliveredAt: order.updatedAt,
    };
  }

  async getOrderStatsByUserIds(userIds: string[]): Promise<Map<string, UserOrderStatsItem>> {
    const unique = [...new Set(userIds.filter(Boolean))];
    const map = new Map<string, UserOrderStatsItem>();
    if (unique.length === 0) return map;

    const orders = await this.prisma.order.findMany({
      where: { userId: { in: unique } },
      select: {
        userId: true,
        orderStatus: true,
        totalAmountVnd: true,
        createdAt: true,
      },
    });

    for (const ord of orders) {
      const prev = map.get(ord.userId) ?? {
        userId: ord.userId,
        orderCount: 0,
        totalSpentVnd: 0,
        lastOrderAt: null,
      };
      prev.orderCount += 1;
      if (ord.orderStatus !== 'CANCELLED') {
        prev.totalSpentVnd += ord.totalAmountVnd;
      }
      if (!prev.lastOrderAt || ord.createdAt > prev.lastOrderAt) {
        prev.lastOrderAt = ord.createdAt;
      }
      map.set(ord.userId, prev);
    }

    return map;
  }
}
