export interface DeliveredPurchaseMatch {
  orderId: string;
  orderCode: string;
  deliveredAt: Date;
}

export interface OrderVerificationPort {
  findDeliveredPurchase(
    userId: string,
    componentId: string,
    preferredOrderId?: string,
  ): Promise<DeliveredPurchaseMatch | null>;
}

export interface UserOrderStatsItem {
  userId: string;
  orderCount: number;
  totalSpentVnd: number;
  lastOrderAt: Date | null;
}

export interface UserOrderStatsPort {
  getOrderStatsByUserIds(userIds: string[]): Promise<Map<string, UserOrderStatsItem>>;
}
