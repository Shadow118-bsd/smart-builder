import { PrismaClient } from '@prisma/client';
import { logger } from '../../../shared/infrastructure/logger.js';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
import type { InventoryPort } from '../../catalog/contracts/index.js';
import type { NotificationPort } from '../../notifications/contracts/index.js';
import type { VoucherPort } from '../../promotions/contracts/index.js';

export const DEFAULT_VIETQR_TTL_MINUTES = 10;
export const DEFAULT_VIETQR_SWEEP_INTERVAL_MS = 60_000;

export interface ExpireVietQrOptions {
  ttlMinutes?: number;
  now?: Date;
  vouchers?: VoucherPort;
  notifications?: NotificationPort;
}

export interface ExpireVietQrResult {
  checkedCount: number;
  expiredOrderIds: string[];
  skippedOrderIds: string[];
  failedOrderIds: string[];
}

export async function expireOverdueVietQrOrders(
  prisma: PrismaClient,
  inventory: InventoryPort,
  audit?: AuditService,
  options: ExpireVietQrOptions = {},
): Promise<ExpireVietQrResult> {
  const ttlMinutes = options.ttlMinutes ?? DEFAULT_VIETQR_TTL_MINUTES;
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - ttlMinutes * 60_000);

  const overdueOrders = await prisma.order.findMany({
    where: {
      paymentMethod: 'BANK_TRANSFER_SEPAY',
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING_CONFIRMATION',
      createdAt: { lt: cutoff },
    },
    select: {
      id: true,
      orderCode: true,
      totalAmountVnd: true,
      createdAt: true,
      ...(options.notifications ? { userId: true } : {}),
    },
  });

  const expiredOrderIds: string[] = [];
  const skippedOrderIds: string[] = [];
  const failedOrderIds: string[] = [];

  for (const order of overdueOrders) {
    try {
      const cancelled = await prisma.$transaction(async (tx) => {
        const updateRes = await tx.order.updateMany({
          where: {
            id: order.id,
            orderStatus: 'PENDING_CONFIRMATION',
            paymentStatus: 'UNPAID',
          },
          data: {
            orderStatus: 'CANCELLED',
          },
        });

        if (updateRes.count !== 1) {
          return false;
        }

        await inventory.releaseStock(tx, order.id);
        await options.vouchers?.releaseVoucher(tx, order.id);

        if (tx.orderStatusHistory && typeof tx.orderStatusHistory.create === 'function') {
          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: 'PENDING_CONFIRMATION',
              toStatus: 'CANCELLED',
              actorRole: 'SYSTEM',
              note: `Tự động hủy do quá hạn thanh toán VietQR ${ttlMinutes} phút`,
            },
          });
        }

        return true;
      });

      if (!cancelled) {
        skippedOrderIds.push(order.id);
        continue;
      }

      expiredOrderIds.push(order.id);
      if (order.userId) {
        await options.notifications?.notify({
          userId: order.userId,
          type: 'ORDER_STATUS',
          title: `Đơn ${order.orderCode} đã hết hạn giữ chỗ`,
          message: `Đơn VietQR chưa thanh toán sau ${ttlMinutes} phút đã tự động hủy và hoàn kho.`,
          linkPage: 'orders',
          linkId: order.id,
        });
      }
      await audit?.record({
        actorId: 'system:vietqr-expiry-worker',
        actorRole: 'SYSTEM',
        action: 'ORDER_AUTO_EXPIRED',
        resource: `order:${order.id}`,
        result: 'SUCCESS',
        context: {
          orderCode: order.orderCode,
          totalAmountVnd: order.totalAmountVnd,
          ttlMinutes,
        },
      });
    } catch (err) {
      failedOrderIds.push(order.id);
      logger.error(
        {
          orderId: order.id,
          orderCode: order.orderCode,
          error: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
        },
        'Failed to auto-expire overdue VietQR order',
      );
    }
  }

  return {
    checkedCount: overdueOrders.length,
    expiredOrderIds,
    skippedOrderIds,
    failedOrderIds,
  };
}

export interface VietQrExpiryWorkerHandle {
  stop: () => void;
  runOnce: () => Promise<ExpireVietQrResult | null>;
}

export function startVietQrExpiryWorker(
  prisma: PrismaClient,
  inventory: InventoryPort,
  options: {
    audit?: AuditService;
    vouchers?: VoucherPort;
    notifications?: NotificationPort;
    ttlMinutes?: number;
    intervalMs?: number;
  } = {},
): VietQrExpiryWorkerHandle {
  const audit = options.audit ?? new AuditService(prisma);
  const intervalMs = options.intervalMs ?? DEFAULT_VIETQR_SWEEP_INTERVAL_MS;
  const ttlMinutes = options.ttlMinutes ?? DEFAULT_VIETQR_TTL_MINUTES;

  let inFlight = false;
  let stopped = false;

  const runOnce = async (): Promise<ExpireVietQrResult | null> => {
    if (stopped || inFlight) return null;
    inFlight = true;
    try {
      const result = await expireOverdueVietQrOrders(prisma, inventory, audit, {
        ttlMinutes,
        vouchers: options.vouchers,
        notifications: options.notifications,
      });
      if (result.expiredOrderIds.length > 0) {
        logger.info(
          {
            expiredCount: result.expiredOrderIds.length,
            expiredOrderIds: result.expiredOrderIds,
          },
          'VietQR expiry sweep cancelled overdue unpaid orders',
        );
      }
      return result;
    } catch (err) {
      logger.error(
        { error: err instanceof Error ? err.message : 'UNKNOWN_ERROR' },
        'VietQR expiry sweep failed',
      );
      return null;
    } finally {
      inFlight = false;
    }
  };

  const timer = setInterval(() => {
    void runOnce();
  }, intervalMs);
  timer.unref?.();

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
    runOnce,
  };
}
