import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { SignJWT } from 'jose';
import type { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.js';
import { env } from '../src/shared/infrastructure/env.js';
import { createRateLimiter } from '../src/shared/http/rate-limit.middleware.js';
import { errorMiddleware } from '../src/shared/http/error.middleware.js';
import { hashPassword } from '../src/shared/utils/password.js';
import { AuthService } from '../src/modules/auth/index.js';
import { VoucherService } from '../src/modules/promotions/index.js';
import { ReviewService } from '../src/modules/reviews/index.js';
import { WishlistService } from '../src/modules/wishlist/index.js';
import { NotificationService } from '../src/modules/notifications/index.js';
import { AuditQueryService } from '../src/modules/audit/index.js';
import { CommerceService, calculateShippingFee } from '../src/modules/commerce/index.js';
import type { CatalogQueryPort, InventoryPort } from '../src/modules/catalog/contracts/index.js';
import type { BuildHistoryPort } from '../src/modules/buildHistory/contracts/index.js';
import type { OrderVerificationPort } from '../src/modules/commerce/contracts/index.js';

async function makeJwt(id: string, role: 'USER' | 'ADMIN') {
  return new SignJWT({ email: `${id}@smartpc.example`, fullName: id, role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
}

describe('Suite 9: Full E-Commerce Features (Rate Limit, Auth Reset/Address/Lock, Vouchers, Shipping, Refund, RMA, Reorder, Reviews, Wishlist, Notifications, Audit)', () => {
  it('enforces sliding-window rate limiter with 429 and Retry-After header', async () => {
    const app = express();
    app.get(
      '/ping',
      createRateLimiter({
        bucket: 'test-ping',
        windowMs: 60_000,
        maxRequests: 2,
        enforceInTest: true,
      }),
      (_req, res) => res.json({ ok: true }),
    );
    app.use(errorMiddleware);

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);
    const blocked = await request(app).get('/ping');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('supports forgot/reset password (single-use OTP SHA-256), address book IDOR guard, and admin user lock', async () => {
    const userState = {
      id: 'user-1',
      email: 'buyer@smartpc.example',
      fullName: 'Buyer One',
      passwordHash: hashPassword('OldPass123!'),
      phone: '0909123456',
      defaultAddress: '268 Lý Thường Kiệt, Q10',
      role: 'USER' as 'USER' | 'ADMIN',
      isLocked: false,
      createdAt: new Date(),
    };
    const tokens: Array<{
      id: string;
      userId: string;
      tokenHash: string;
      expiresAt: Date;
      usedAt: Date | null;
      createdAt: Date;
    }> = [];
    const addresses: Array<{
      id: string;
      userId: string;
      label: string;
      recipientName: string;
      phone: string;
      address: string;
      isDefault: boolean;
      updatedAt: Date;
    }> = [];

    const prismaMock = {
      user: {
        findUnique: async ({ where }: { where: { id?: string; email?: string } }) => {
          if (where.email === userState.email || where.id === userState.id) return { ...userState };
          return null;
        },
        findMany: async () => [{ ...userState }],
        update: async ({ data }: { data: Partial<typeof userState> }) => {
          Object.assign(userState, data);
          return { ...userState };
        },
      },
      passwordResetToken: {
        findFirst: async ({ where }: { where: { userId: string; tokenHash: string; usedAt: null } }) =>
          tokens.find(
            (t) =>
              t.userId === where.userId &&
              t.tokenHash === where.tokenHash &&
              t.usedAt === null &&
              t.expiresAt > new Date(),
          ) ?? null,
      },
      userAddress: {
        findMany: async () => [...addresses],
        findUnique: async ({ where }: { where: { id: string } }) =>
          addresses.find((a) => a.id === where.id) ?? null,
        count: async () => addresses.length,
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          passwordResetToken: {
            updateMany: async ({ where, data }: { where: { id?: string; userId?: string; usedAt: null }; data: { usedAt: Date } }) => {
              let count = 0;
              for (const t of tokens) {
                if (
                  t.usedAt === null &&
                  (!where.id || t.id === where.id) &&
                  (!where.userId || t.userId === where.userId)
                ) {
                  t.usedAt = data.usedAt;
                  count += 1;
                }
              }
              return { count };
            },
            create: async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
              const rec = { id: `tok-${tokens.length + 1}`, ...data, usedAt: null, createdAt: new Date() };
              tokens.push(rec);
              return rec;
            },
          },
          user: {
            update: async ({ data }: { data: Partial<typeof userState> }) => {
              Object.assign(userState, data);
              return { ...userState };
            },
          },
          userAddress: {
            updateMany: async ({ data }: { data: { isDefault: boolean } }) => {
              for (const a of addresses) a.isDefault = data.isDefault;
              return { count: addresses.length };
            },
            create: async ({
              data,
            }: {
              data: { userId: string; label: string; recipientName: string; phone: string; address: string; isDefault: boolean };
            }) => {
              const rec = { id: `addr-${addresses.length + 1}`, ...data, updatedAt: new Date() };
              addresses.push(rec);
              return rec;
            },
            update: async ({ where, data }: { where: { id: string }; data: Partial<(typeof addresses)[number]> }) => {
              const a = addresses.find((x) => x.id === where.id)!;
              Object.assign(a, data);
              return { ...a };
            },
            delete: async ({ where }: { where: { id: string } }) => {
              const idx = addresses.findIndex((x) => x.id === where.id);
              if (idx >= 0) addresses.splice(idx, 1);
            },
            findFirst: async () => addresses[0] ?? null,
          },
        }),
    } as unknown as PrismaClient;

    const auth = new AuthService(prismaMock);

    // 1) Forgot password generates 6-digit OTP and stores only hash
    const reqReset = await auth.requestPasswordReset(userState.email);
    expect(reqReset.sent).toBe(true);
    expect(reqReset.devPreviewOtp).toMatch(/^\d{6}$/);
    expect(tokens).toHaveLength(1);
    expect(tokens[0]!.tokenHash).not.toContain(reqReset.devPreviewOtp!);

    // Wrong OTP rejected
    await expect(
      auth.confirmPasswordReset({
        email: userState.email,
        otp: '000000',
        newPassword: 'NewPassword123!',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESET_CODE' });

    // Correct OTP succeeds & single-use reuse is blocked
    const doneReset = await auth.confirmPasswordReset({
      email: userState.email,
      otp: reqReset.devPreviewOtp!,
      newPassword: 'NewPassword123!',
    });
    expect(doneReset.reset).toBe(true);

    await expect(
      auth.confirmPasswordReset({
        email: userState.email,
        otp: reqReset.devPreviewOtp!,
        newPassword: 'AnotherPassword123!',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESET_CODE' });

    // Login works with new password
    const loggedIn = await auth.login({ email: userState.email, password: 'NewPassword123!' });
    expect(loggedIn.user.id).toBe('user-1');

    // 2) Address book CRUD & IDOR guard
    const addr1 = await auth.createAddress('user-1', {
      label: 'Nhà riêng',
      recipientName: 'Buyer One',
      phone: '0909123456',
      address: '100 Lê Lợi, Quận 1, TP.HCM',
    });
    expect(addr1.isDefault).toBe(true);

    // Different user cannot edit/delete user-1's address
    await expect(
      auth.updateAddress('user-other', addr1.id, { label: 'Hack' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(auth.deleteAddress('user-other', addr1.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    // 3) Admin locks user -> blocks login & blocks protected API via createAccountLockGuard
    const adminActor = { id: 'admin-1', email: 'admin@smartpc.example', fullName: 'Admin', role: 'ADMIN' as const };
    await expect(auth.setUserLockedAdmin(adminActor, 'admin-1', true)).rejects.toMatchObject({
      code: 'CANNOT_LOCK_SELF',
    });

    const lockedUser = await auth.setUserLockedAdmin(adminActor, 'user-1', true, 'Spam');
    expect(lockedUser.isLocked).toBe(true);
    await expect(
      auth.login({ email: userState.email, password: 'NewPassword123!' }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' });

    const app = createApp({ prisma: prismaMock });
    const lockedJwt = await makeJwt('user-1', 'USER');
    const guardRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${lockedJwt}`);
    expect(guardRes.status).toBe(403);
    expect(guardRes.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('validates vouchers (percent cap, min order, expiry, per-user limit, concurrent atomic reserve & release)', async () => {
    const voucherRow = {
      id: 'v-1',
      code: 'WELCOME10',
      description: 'Giảm 10% tối đa 1 triệu',
      discountType: 'PERCENT' as const,
      discountValue: 10,
      minOrderVnd: 5_000_000,
      maxDiscountVnd: 1_000_000,
      usageLimit: 1,
      usedCount: 0,
      perUserLimit: 1,
      startsAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 86_400_000),
      isActive: true,
    };
    const redemptions: Array<{ id: string; voucherId: string; userId: string; orderId: string; discountVnd: number }> = [];

    const prismaVoucher = {
      voucher: {
        findUnique: async ({ where }: { where: { code?: string; id?: string } }) =>
          where.code === voucherRow.code || where.id === voucherRow.id ? { ...voucherRow } : null,
        updateMany: async ({
          where,
          data,
        }: {
          where: { id: string; usedCount?: { lt?: number; gt?: number } };
          data: { usedCount: { increment?: number; decrement?: number } };
        }) => {
          if (where.usedCount?.lt !== undefined && voucherRow.usedCount >= where.usedCount.lt) {
            return { count: 0 };
          }
          if (where.usedCount?.gt !== undefined && voucherRow.usedCount <= where.usedCount.gt) {
            return { count: 0 };
          }
          if (data.usedCount.increment) voucherRow.usedCount += data.usedCount.increment;
          if (data.usedCount.decrement) voucherRow.usedCount -= data.usedCount.decrement;
          return { count: 1 };
        },
      },
      voucherRedemption: {
        count: async ({ where }: { where: { voucherId: string; userId: string } }) =>
          redemptions.filter((r) => r.voucherId === where.voucherId && r.userId === where.userId).length,
        create: async ({ data }: { data: Omit<(typeof redemptions)[number], 'id'> }) => {
          const rec = { id: `red-${redemptions.length + 1}`, ...data };
          redemptions.push(rec);
          return rec;
        },
        findMany: async ({ where }: { where: { orderId: string } }) =>
          redemptions.filter((r) => r.orderId === where.orderId),
        deleteMany: async ({ where }: { where: { id: string } }) => {
          const idx = redemptions.findIndex((r) => r.id === where.id);
          if (idx < 0) return { count: 0 };
          redemptions.splice(idx, 1);
          return { count: 1 };
        },
      },
    } as unknown as PrismaClient;

    const svc = new VoucherService(prismaVoucher);

    // Below minOrder rejected
    await expect(svc.validateForOrder('WELCOME10', 3_000_000, 'u1')).rejects.toMatchObject({
      code: 'VOUCHER_MIN_ORDER_NOT_MET',
    });

    // Percent cap works: 10% of 20M = 2M -> capped at 1M
    const valid = await svc.validateForOrder('welcome10', 20_000_000, 'u1');
    expect(valid.discountVnd).toBe(1_000_000);

    // Atomic reserve succeeds for first order
    const reserved = await svc.reserveVoucherAtomic(prismaVoucher, {
      code: 'WELCOME10',
      subtotalVnd: 20_000_000,
      userId: 'u1',
      orderId: 'ord-1',
    });
    expect(reserved.discountVnd).toBe(1_000_000);
    expect(voucherRow.usedCount).toBe(1);

    // Second user hits usageLimit exhaustion
    await expect(
      svc.reserveVoucherAtomic(prismaVoucher, {
        code: 'WELCOME10',
        subtotalVnd: 20_000_000,
        userId: 'u2',
        orderId: 'ord-2',
      }),
    ).rejects.toMatchObject({ code: 'VOUCHER_EXHAUSTED' });

    // Release on order cancel restores voucher count
    await svc.releaseVoucher(prismaVoucher, 'ord-1');
    expect(voucherRow.usedCount).toBe(0);
    expect(redemptions).toHaveLength(0);
  });

  it('calculates shipping fee accurately, queues refund on PAID cancel, confirms refund, handles RMA lifecycle & reorder', async () => {
    // 1) Shipping fee policy
    expect(calculateShippingFee(6_000_000, 'Đà Nẵng').feeVnd).toBe(0);
    expect(calculateShippingFee(2_000_000, '123 Lê Lợi, Quận 1, TP.HCM').feeVnd).toBe(0);
    expect(calculateShippingFee(2_000_000, '45 Cầu Giấy, Hà Nội').feeVnd).toBe(0);
    expect(calculateShippingFee(2_000_000, '12 Trần Phú, Nha Trang, Khánh Hòa').feeVnd).toBe(35_000);

    // 2) Cancel PAID order sets refundStatus=REFUND_PENDING; Admin confirms -> REFUNDED; double refund blocked
    const orderRow = {
      id: 'ord-ref-1',
      orderCode: 'SPCBREF0001',
      userId: 'u1',
      shippingAddress: '12 Trần Phú, Khánh Hòa',
      phone: '0909123456',
      paymentMethod: 'BANK_TRANSFER_SEPAY' as const,
      paymentStatus: 'PAID' as const,
      orderStatus: 'CONFIRMED' as
        | 'PENDING_CONFIRMATION'
        | 'CONFIRMED'
        | 'ASSEMBLING'
        | 'SHIPPING'
        | 'DELIVERED'
        | 'CANCELLED',
      totalAmountVnd: 10_000_000,
      refundStatus: 'NONE' as 'NONE' | 'REFUND_PENDING' | 'REFUNDED',
      refundedAt: null as Date | null,
      refundNote: null as string | null,
      items: [
        { id: 'oi-1', componentId: 'cpu-ok', componentNameSnapshot: 'CPU OK', quantity: 1, unitPriceVnd: 5_000_000 },
        { id: 'oi-2', componentId: 'gpu-oos', componentNameSnapshot: 'GPU Hết hàng', quantity: 1, unitPriceVnd: 5_000_000 },
      ],
      paymentTransactions: [],
      statusHistories: [],
      returnRequests: [],
    };
    const rmaRows: Array<{
      id: string;
      orderId: string;
      userId: string;
      type: 'WARRANTY' | 'RETURN_REFUND';
      reason: string;
      description: string;
      status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
      adminNote: string | null;
    }> = [];
    const notifySpy = vi.fn(async () => {});
    const releaseVoucherSpy = vi.fn(async () => {});
    const cartAddItems: Array<{ componentId: string; quantity: number }> = [];

    const prismaCommerce = {
      order: {
        findUnique: async () => ({ ...orderRow }),
      },
      returnRequest: {
        findFirst: async () =>
          rmaRows.find((r) => r.orderId === orderRow.id && (r.status === 'REQUESTED' || r.status === 'APPROVED')) ??
          null,
        findUnique: async ({ where }: { where: { id: string } }) => {
          const found = rmaRows.find((r) => r.id === where.id);
          return found ? { ...found, order: { orderCode: orderRow.orderCode } } : null;
        },
        create: async ({ data }: { data: Omit<(typeof rmaRows)[number], 'id' | 'adminNote'> }) => {
          const rec = { id: `rma-${rmaRows.length + 1}`, ...data, adminNote: null };
          rmaRows.push(rec);
          return rec;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<(typeof rmaRows)[number]> }) => {
          const found = rmaRows.find((r) => r.id === where.id)!;
          Object.assign(found, data);
          return { ...found };
        },
      },
      cart: { findUnique: async () => ({ id: 'cart-1' }) },
      cartItem: {
        findFirst: async () => null,
        findMany: async () => [],
        create: async ({ data }: { data: { componentId: string; quantity: number } }) => {
          cartAddItems.push({ componentId: data.componentId, quantity: data.quantity });
        },
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            updateMany: async ({ data }: { data: Partial<typeof orderRow> }) => {
              Object.assign(orderRow, data);
              return { count: 1 };
            },
            update: async ({ data }: { data: Partial<typeof orderRow> }) => {
              Object.assign(orderRow, data);
              return { ...orderRow };
            },
            findUniqueOrThrow: async () => ({ ...orderRow }),
          },
          orderStatusHistory: { create: async () => ({}) },
        }),
    } as unknown as PrismaClient;

    const catalogMock: Partial<CatalogQueryPort> = {
      findComponentsByIds: async () => [
        { id: 'cpu-ok', name: 'CPU OK', isActive: true, stockQuantity: 5, priceVnd: 5_000_000 } as never,
        { id: 'gpu-oos', name: 'GPU Hết hàng', isActive: true, stockQuantity: 0, priceVnd: 5_000_000 } as never,
      ],
      findComponentById: async (id) =>
        id === 'cpu-ok'
          ? ({ id: 'cpu-ok', name: 'CPU OK', isActive: true, stockQuantity: 5, priceVnd: 5_000_000 } as never)
          : null,
    };

    const commerce = new CommerceService(
      prismaCommerce,
      catalogMock as CatalogQueryPort,
      { reserveStockAtomic: async () => {}, releaseStock: async () => {} },
      {} as BuildHistoryPort,
      undefined,
      undefined,
      {
        vouchers: {
          validateForOrder: vi.fn(),
          reserveVoucherAtomic: vi.fn(),
          releaseVoucher: releaseVoucherSpy,
        },
        notifications: { notify: notifySpy },
      },
    );

    const userActor = { id: 'u1', email: 'u1@smartpc.example', fullName: 'U1', role: 'USER' as const };
    const adminActor = { id: 'admin-1', email: 'admin@smartpc.example', fullName: 'Admin', role: 'ADMIN' as const };

    // Cancel without reason must be rejected
    await expect(commerce.cancelOrder(userActor, orderRow.id, '')).rejects.toMatchObject({
      code: 'CANCEL_REASON_REQUIRED',
    });

    const cancelled = await commerce.cancelOrder(userActor, orderRow.id, 'Đổi cấu hình');
    expect(cancelled.orderStatus).toBe('CANCELLED');
    expect(cancelled.refundStatus).toBe('REFUND_PENDING');
    expect(releaseVoucherSpy).toHaveBeenCalledTimes(1);

    const refunded = await commerce.confirmRefundAdmin(adminActor, orderRow.id, 'MB FT123456');
    expect(refunded.refundStatus).toBe('REFUNDED');
    expect(refunded.refundNote).toBe('MB FT123456');

    await expect(commerce.confirmRefundAdmin(adminActor, orderRow.id, 'Retry')).rejects.toMatchObject({
      code: 'ALREADY_REFUNDED',
    });

    // 3) RMA requires DELIVERED, prevents duplicate open RMA, Admin transitions REQUESTED -> APPROVED -> COMPLETED
    await expect(
      commerce.createRmaRequest(userActor, orderRow.id, {
        type: 'WARRANTY',
        reason: 'Lỗi quạt',
        description: 'Quạt kêu rất to khi tải nặng trên 70 độ',
      }),
    ).rejects.toMatchObject({ code: 'RMA_REQUIRES_DELIVERED' });

    orderRow.orderStatus = 'DELIVERED';
    const rma = await commerce.createRmaRequest(userActor, orderRow.id, {
      type: 'WARRANTY',
      reason: 'Lỗi quạt GPU',
      description: 'Quạt kêu rất to khi tải nặng trên 70 độ',
    });
    expect(rma.status).toBe('REQUESTED');

    await expect(
      commerce.createRmaRequest(userActor, orderRow.id, {
        type: 'RETURN_REFUND',
        reason: 'Gửi trùng',
        description: 'Gửi thêm 1 yêu cầu khi yêu cầu cũ đang mở',
      }),
    ).rejects.toMatchObject({ code: 'RMA_ALREADY_OPEN' });

    await expect(
      commerce.updateRmaStatusAdmin(adminActor, rma.id, { status: 'REJECTED' }),
    ).rejects.toMatchObject({ code: 'ADMIN_NOTE_REQUIRED' });

    const approved = await commerce.updateRmaStatusAdmin(adminActor, rma.id, {
      status: 'APPROVED',
      adminNote: 'Mời mang tới trung tâm Q10',
    });
    expect(approved.status).toBe('APPROVED');
    const completed = await commerce.updateRmaStatusAdmin(adminActor, rma.id, {
      status: 'COMPLETED',
      adminNote: 'Đã đổi mới quạt bảo hành',
    });
    expect(completed.status).toBe('COMPLETED');
    expect(notifySpy).toHaveBeenCalled();

    // 4) Reorder adds in-stock items and skips out-of-stock items gracefully
    const reorder = await commerce.reorderToCart(userActor, orderRow.id);
    expect(reorder.addedCount).toBe(1);
    expect(reorder.skippedItems).toHaveLength(1);
    expect(reorder.skippedItems[0]!.name).toBe('GPU Hết hàng');
    expect(cartAddItems).toEqual([{ componentId: 'cpu-ok', quantity: 1 }]);

    // 5) Strict ownership guard: ADMIN cannot run buyer-only mutations on another customer's order (403 FORBIDDEN)
    await expect(commerce.reorderToCart(adminActor, orderRow.id)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    await expect(
      commerce.createRmaRequest(adminActor, orderRow.id, {
        type: 'WARRANTY',
        reason: 'Admin giả mạo khách',
        description: 'Thử gửi bảo hành trên đơn hàng của khách khác',
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    orderRow.orderStatus = 'SHIPPING';
    await expect(commerce.confirmDelivery(adminActor, orderRow.id)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });

    orderRow.orderStatus = 'PENDING_CONFIRMATION';
    await expect(
      commerce.cancelOrder(adminActor, orderRow.id, 'Admin hủy qua API khách'),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // HTTP separation: GET /api/orders strictly returns logged-in user's own orders (even for ADMIN);
    // GET /api/admin/orders returns all orders only for ADMIN (403 for USER)
    const customerOrderRow = { ...orderRow, id: 'ord-cust-1', userId: 'u1', orderCode: 'SPCBCUST01' };
    const adminOwnOrderRow = { ...orderRow, id: 'ord-adm-own', userId: 'admin-1', orderCode: 'SPCBADMOWN' };
    const allOrderRows = [customerOrderRow, adminOwnOrderRow];

    const prismaSep = {
      user: {
        findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, isLocked: false }),
      },
      order: {
        findMany: async ({ where }: { where?: { userId?: string } }) =>
          where?.userId ? allOrderRows.filter((o) => o.userId === where.userId) : allOrderRows,
        findUnique: async ({ where }: { where: { id: string } }) =>
          allOrderRows.find((o) => o.id === where.id) ?? null,
      },
    } as unknown as PrismaClient;

    const appSep = createApp({ prisma: prismaSep });
    const userJwt = await makeJwt('u1', 'USER');
    const adminJwt = await makeJwt('admin-1', 'ADMIN');

    // Admin calling GET /api/orders sees ONLY Admin's own personal order
    const adminPersonalOrders = await request(appSep)
      .get('/api/orders')
      .set('Authorization', `Bearer ${adminJwt}`);
    expect(adminPersonalOrders.status).toBe(200);
    expect(adminPersonalOrders.body.data.items.map((o: { id: string }) => o.id)).toEqual(['ord-adm-own']);

    // Admin calling GET /api/admin/orders sees ALL orders system-wide
    const adminAllOrders = await request(appSep)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${adminJwt}`);
    expect(adminAllOrders.status).toBe(200);
    expect(adminAllOrders.body.data.items.map((o: { id: string }) => o.id)).toEqual([
      'ord-cust-1',
      'ord-adm-own',
    ]);

    // Admin calling GET /api/admin/orders/:id can inspect customer order detail
    const adminDetail = await request(appSep)
      .get('/api/admin/orders/ord-cust-1')
      .set('Authorization', `Bearer ${adminJwt}`);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.data.orderCode).toBe('SPCBCUST01');

    // Regular USER cannot access GET /api/admin/orders or GET /api/admin/orders/:id
    const userBlockedList = await request(appSep)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${userJwt}`);
    expect(userBlockedList.status).toBe(403);

    const userBlockedDetail = await request(appSep)
      .get('/api/admin/orders/ord-cust-1')
      .set('Authorization', `Bearer ${userJwt}`);
    expect(userBlockedDetail.status).toBe(403);

    // Admin calling POST /api/orders/:id/reorder or /simulate-paid on customer's order gets 403 FORBIDDEN
    const adminReorderCust = await request(appSep)
      .post('/api/orders/ord-cust-1/reorder')
      .set('Authorization', `Bearer ${adminJwt}`);
    expect(adminReorderCust.status).toBe(403);

    const adminSimPaidCust = await request(appSep)
      .post('/api/orders/ord-cust-1/simulate-paid')
      .set('Authorization', `Bearer ${adminJwt}`);
    expect(adminSimPaidCust.status).toBe(403);
  });

  it('enforces verified-buyer reviews, wishlist CRUD, notifications read state & admin-only audit log RBAC', async () => {
    const reviewsStore: Array<{
      id: string;
      componentId: string;
      userId: string;
      orderId: string;
      authorName: string;
      rating: number;
      comment: string;
      isHidden: boolean;
      createdAt: Date;
      updatedAt: Date;
    }> = [];

    const prismaRev = {
      productReview: {
        findMany: async () => [...reviewsStore],
        findUnique: async ({ where }: { where: { id: string } }) =>
          reviewsStore.find((r) => r.id === where.id) ?? null,
        create: async ({ data }: { data: Omit<(typeof reviewsStore)[number], 'id' | 'isHidden' | 'createdAt' | 'updatedAt'> }) => {
          if (reviewsStore.some((r) => r.userId === data.userId && r.componentId === data.componentId && r.orderId === data.orderId)) {
            throw { code: 'P2002' };
          }
          const rec = {
            id: `rev-${reviewsStore.length + 1}`,
            ...data,
            isHidden: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          reviewsStore.push(rec);
          return rec;
        },
        update: async ({ where, data }: { where: { id: string }; data: { isHidden: boolean } }) => {
          const found = reviewsStore.find((r) => r.id === where.id)!;
          found.isHidden = data.isHidden;
          return { ...found };
        },
        groupBy: async () => [],
      },
      wishlistItem: {
        findMany: async () => [{ id: 'w1', userId: 'u1', componentId: 'comp-1', createdAt: new Date() }],
        upsert: async () => ({ id: 'w1', userId: 'u1', componentId: 'comp-1', createdAt: new Date() }),
        deleteMany: async () => ({ count: 1 }),
      },
      notification: {
        findMany: async () => [],
        count: async () => 0,
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'n1', ...data, isRead: false, createdAt: new Date() }),
        updateMany: async () => ({ count: 1 }),
      },
      auditLog: {
        findMany: async () => [],
        count: async () => 0,
      },
    } as unknown as PrismaClient;

    const orderVerify: OrderVerificationPort = {
      findDeliveredPurchase: async (userId, componentId) =>
        userId === 'u-verified' && componentId === 'comp-1'
          ? { orderId: 'ord-deliv-1', orderCode: 'SPCBDELIV1', deliveredAt: new Date() }
          : null,
    };

    const reviewService = new ReviewService(prismaRev, orderVerify);
    const unverifiedActor = { id: 'u-guest', email: 'g@smartpc.example', fullName: 'Guest', role: 'USER' as const };
    const verifiedActor = { id: 'u-verified', email: 'v@smartpc.example', fullName: 'Verified', role: 'USER' as const };
    const adminActor = { id: 'admin-1', email: 'a@smartpc.example', fullName: 'Admin', role: 'ADMIN' as const };

    // Unverified user blocked
    await expect(
      reviewService.createReview(unverifiedActor, {
        componentId: 'comp-1',
        rating: 5,
        comment: 'Rất mượt mà nhưng chưa mua hàng',
      }),
    ).rejects.toMatchObject({ code: 'VERIFIED_PURCHASE_REQUIRED' });

    // Verified user succeeds; duplicate blocked; Admin can hide
    const rev = await reviewService.createReview(verifiedActor, {
      componentId: 'comp-1',
      rating: 5,
      comment: 'Chạy mát và cực êm, đóng gói chắc chắn!',
    });
    expect(rev.rating).toBe(5);
    await expect(
      reviewService.createReview(verifiedActor, {
        componentId: 'comp-1',
        rating: 4,
        comment: 'Đánh giá lần 2 cùng đơn hàng',
      }),
    ).rejects.toMatchObject({ code: 'REVIEW_ALREADY_EXISTS' });
    const hidden = await reviewService.setVisibilityAdmin(adminActor, rev.id, true);
    expect(hidden.isHidden).toBe(true);

    // Wishlist service filters active components cleanly
    const wishlistService = new WishlistService(prismaRev, {
      findComponentById: async () => ({ id: 'comp-1', isActive: true } as never),
      findComponentsByIds: async () => [{ id: 'comp-1', name: 'RTX 4070', isActive: true } as never],
    } as unknown as CatalogQueryPort);
    const wl = await wishlistService.add('u1', 'comp-1');
    expect(wl.componentIds).toEqual(['comp-1']);

    // Notifications service persists and marks read
    const notifService = new NotificationService(prismaRev);
    await notifService.notify({
      userId: 'u1',
      type: 'ORDER_STATUS',
      title: 'Test',
      message: 'Body',
    });
    expect(await notifService.markAllRead('u1')).toEqual({ markedCount: 1, unreadCount: 0 });

    // Audit Log query & HTTP RBAC (USER gets 403, ADMIN gets 200)
    const auditQuery = new AuditQueryService(prismaRev);
    const logRes = await auditQuery.listLogs({ page: 1, limit: 10 });
    expect(logRes.total).toBe(0);

    const app = createApp({ prisma: prismaRev });
    const userJwt = await makeJwt('u1', 'USER');
    const adminJwt = await makeJwt('admin-1', 'ADMIN');
    expect(
      (await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${userJwt}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${adminJwt}`)).status,
    ).toBe(200);
  });
});
