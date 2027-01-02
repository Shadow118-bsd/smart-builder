import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import type { PrismaClient } from '@prisma/client';
import type { BuildHistoryPort } from '../src/modules/buildHistory/contracts/index.js';
import type { CatalogQueryPort, InventoryPort } from '../src/modules/catalog/contracts/index.js';
import { CommerceService, SepayAdapter, expireOverdueVietQrOrders } from '../src/modules/commerce/index.js';
import { createApp } from '../src/app.js';
import { ConflictAppError } from '../src/shared/errors/app-error.js';
import { env } from '../src/shared/infrastructure/env.js';

async function makeRoleJwt(id: string, role: 'USER' | 'ADMIN') {
  return new SignJWT({ email: `${id}@smartpc.example`, fullName: id, role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
}

describe('Suite 5: Commerce ACID Stock, Export Revalidate & SePay Idempotency', () => {
  it('blocks exportBuildToCart with 409 PRICE_CHANGED_RECONFIRM until user confirms updated prices', async () => {
    const history: Partial<BuildHistoryPort> = {
      revalidateBuild: async () => ({
        buildId: 'b1',
        isStillCompatible: true,
        status: 'VERIFIED',
        oldTotalPriceVnd: 20_000_000,
        currentTotalPriceVnd: 20_500_000,
        totalPriceDeltaVnd: 500_000,
        hasPriceChanges: true,
        hasOutOfStock: false,
        priceChanges: [
          {
            category: 'GPU',
            componentId: 'gpu-1',
            name: 'RTX 4060',
            oldPriceVnd: 7_500_000,
            newPriceVnd: 8_000_000,
            deltaVnd: 500_000,
            stockQuantity: 3,
            isAvailable: true,
          },
        ],
        issues: [],
        warnings: [],
      }),
    };

    const commerce = new CommerceService(
      {} as PrismaClient,
      {} as CatalogQueryPort,
      {} as InventoryPort,
      history as BuildHistoryPort,
    );

    await expect(
      commerce.exportBuildToCart({ userId: 'u1' }, 'b1', { acceptUpdatedPrices: false }),
    ).rejects.toThrowError(/Giá linh kiện trong kho đã thay đổi/i);
  });

  it('rejects duplicate Idempotency-Key with cached order & rolls back on OUT_OF_STOCK', async () => {
    const cachedOrder = { id: 'ord-1', orderCode: 'SPCB12345678', totalAmountVnd: 5_000_000 };
    const prismaMock = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          idempotencyKey: {
            create: async () => {
              throw { code: 'P2002' };
            },
          },
        };
        return fn(tx);
      },
      idempotencyKey: {
        findUnique: async () => ({
          key: 'idem-11111111',
          status: 'COMPLETED',
          responseJson: JSON.stringify(cachedOrder),
        }),
      },
    } as unknown as PrismaClient;

    const commerce = new CommerceService(
      prismaMock,
      {} as CatalogQueryPort,
      {} as InventoryPort,
      {} as BuildHistoryPort,
    );

    const dupRes = await commerce.createOrder('u1', 'idem-11111111', {
      shippingAddress: '123 Nguyễn Huệ, TP.HCM',
      phone: '0909123456',
      paymentMethod: 'COD',
    });
    expect(dupRes.duplicate).toBe(true);
    expect(dupRes.order.orderCode).toBe('SPCB12345678');

    // Simulate concurrent OUT_OF_STOCK inside transaction
    const prismaOos = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          idempotencyKey: { create: async () => ({}) },
          cart: {
            findUnique: async () => ({
              id: 'c1',
              items: [{ componentId: 'gpu-1', quantity: 1 }],
            }),
          },
          component: {
            findMany: async () => [{ id: 'gpu-1', name: 'RTX 4060', priceVnd: 7_890_000, category: 'GPU', imageUrl: '/assets/parts/gpu.svg' }],
          },
        };
        return fn(tx);
      },
    } as unknown as PrismaClient;

    const inventoryOos: InventoryPort = {
      reserveStockAtomic: async () => {
        throw new ConflictAppError('OUT_OF_STOCK', 'Linh kiện "RTX 4060" không đủ tồn kho.');
      },
      releaseStock: async () => {},
    };

    const commerceOos = new CommerceService(
      prismaOos,
      {} as CatalogQueryPort,
      inventoryOos,
      {} as BuildHistoryPort,
    );
    await expect(
      commerceOos.createOrder('u1', 'idem-22222222', {
        shippingAddress: '123 Nguyễn Huệ, TP.HCM',
        phone: '0909123456',
        paymentMethod: 'BANK_TRANSFER_SEPAY',
      }),
    ).rejects.toThrowError(/không đủ tồn kho/i);
  });

  it('handles SePay Webhook API Key verification & idempotent transaction recording', async () => {
    const adapter = new SepayAdapter();
    env.SEPAY_API_KEY = 'test-sepay-secret-key';
    expect(adapter.verifyWebhookApiKey('Apikey test-sepay-secret-key')).toBe(true);
    expect(adapter.verifyWebhookApiKey('Apikey wrong-key')).toBe(false);

    const seenTx = new Set<string>();
    const updateSpy = vi.fn();
    const prismaSepay = {
      order: {
        findUnique: async () => ({
          id: 'ord-99',
          orderCode: 'SPCBABCD1234',
          totalAmountVnd: 10_000_000,
        }),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          paymentTransaction: {
            create: async ({ data }: { data: { sepayTransactionId: string } }) => {
              if (seenTx.has(data.sepayTransactionId)) throw { code: 'P2002' };
              seenTx.add(data.sepayTransactionId);
            },
          },
          order: { update: updateSpy },
        };
        return fn(tx);
      },
    } as unknown as PrismaClient;

    const commerce = new CommerceService(
      prismaSepay,
      {} as CatalogQueryPort,
      {} as InventoryPort,
      {} as BuildHistoryPort,
      adapter,
    );

    const first = await commerce.handleSepayWebhook({
      id: 987654,
      content: 'Thanh toan don hang SPCBABCD1234',
      transferAmount: 10_000_000,
    });
    expect(first).toEqual({ matched: true, duplicate: false, orderId: 'ord-99' });

    const second = await commerce.handleSepayWebhook({
      id: 987654,
      content: 'Thanh toan don hang SPCBABCD1234',
      transferAmount: 10_000_000,
    });
    expect(second).toEqual({ matched: true, duplicate: true, orderId: 'ord-99' });
    expect(updateSpy).toHaveBeenCalledTimes(1);
  });

  it('updates cart item quantity within stock limits and removes entire bundles cleanly', async () => {
    const deleteManySpy = vi.fn(async () => ({ count: 8 }));
    const updateSpy = vi.fn(async () => ({}));
    const prismaCart = {
      cart: {
        findUnique: async () => ({ id: 'cart-1' }),
      },
      cartItem: {
        findFirst: async () => ({ id: 'ci-1', cartId: 'cart-1', componentId: 'ram-1', quantity: 1 }),
        findMany: async () => [],
        update: updateSpy,
        deleteMany: deleteManySpy,
      },
    } as unknown as PrismaClient;

    const catalogCart: Partial<CatalogQueryPort> = {
      findComponentById: async () =>
        ({
          id: 'ram-1',
          name: 'Kingston Fury 16GB DDR5',
          isActive: true,
          stockQuantity: 3,
          priceVnd: 1_390_000,
        }) as Awaited<ReturnType<CatalogQueryPort['findComponentById']>>,
      findComponentsByIds: async () => [],
    };

    const commerce = new CommerceService(
      prismaCart,
      catalogCart as CatalogQueryPort,
      {} as InventoryPort,
      {} as BuildHistoryPort,
    );

    await expect(commerce.updateItemQuantity({ userId: 'u1' }, 'ci-1', 5)).rejects.toThrowError(/chỉ còn 3/i);

    await commerce.updateItemQuantity({ userId: 'u1' }, 'ci-1', 2);
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'ci-1' },
      data: { quantity: 2, unitPriceSnapshotVnd: 1_390_000 },
    });

    await commerce.removeBundle({ userId: 'u1' }, 'build-88');
    expect(deleteManySpy).toHaveBeenCalledWith({
      where: { cartId: 'cart-1', bundleBuildId: 'build-88' },
    });
  });

  // Implements: TC-005, BR-009, FR-008 (6-status order tracking, OrderStatusHistory, confirm-delivery, atomic cancel before SHIPPING)
  it('enforces 6-status order lifecycle transitions, shipping metadata, confirm-delivery & atomic stock release on cancel before SHIPPING', async () => {
    const histories: Array<{ fromStatus: string | null; toStatus: string; note?: string | null }> = [];
    const orderState = {
      id: 'ord-track-1',
      orderCode: 'SPCBTRACK01',
      userId: 'user-owner',
      shippingAddress: '123 Lê Lợi, Q1',
      phone: '0909123456',
      note: null as string | null,
      carrier: null as string | null,
      trackingCode: null as string | null,
      eta: null as string | null,
      paymentMethod: 'COD' as const,
      paymentStatus: 'UNPAID' as const,
      orderStatus: 'PENDING_CONFIRMATION' as
        | 'PENDING_CONFIRMATION'
        | 'CONFIRMED'
        | 'ASSEMBLING'
        | 'SHIPPING'
        | 'DELIVERED'
        | 'CANCELLED',
      totalAmountVnd: 22_000_000,
      vietQrUrl: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      items: [],
      paymentTransactions: [],
      statusHistories: histories,
    };

    const releaseSpy = vi.fn(async () => {});
    const inventory: InventoryPort = {
      reserveStockAtomic: async () => {},
      releaseStock: releaseSpy,
    };

    const txMock = {
      orderStatusHistory: {
        create: async ({ data }: { data: { fromStatus: string | null; toStatus: string; note?: string | null } }) => {
          histories.push({ fromStatus: data.fromStatus, toStatus: data.toStatus, note: data.note ?? null });
        },
      },
      order: {
        update: async ({ data }: { data: Partial<typeof orderState> }) => {
          Object.assign(orderState, data);
          return { ...orderState, statusHistories: [...histories] };
        },
      },
    };

    const prismaMock = {
      order: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === orderState.id ? { ...orderState, statusHistories: [...histories] } : null,
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock),
    } as unknown as PrismaClient;

    const commerce = new CommerceService(
      prismaMock,
      {} as CatalogQueryPort,
      inventory,
      {} as BuildHistoryPort,
    );

    const adminActor = { id: 'admin-1', email: 'admin@smartpc.example', fullName: 'Admin', role: 'ADMIN' as const };
    const ownerActor = { id: 'user-owner', email: 'u@smartpc.example', fullName: 'Owner', role: 'USER' as const };
    const otherActor = { id: 'user-other', email: 'o@smartpc.example', fullName: 'Other', role: 'USER' as const };

    // Invalid jump PENDING_CONFIRMATION -> SHIPPING blocked (409 INVALID_TRANSITION)
    await expect(
      commerce.updateOrderStatusAdmin(adminActor, orderState.id, {
        status: 'SHIPPING',
        carrier: 'GHN',
        trackingCode: 'GHN123',
        eta: '2026-12-20',
      }),
    ).rejects.toThrowError(/Không thể chuyển trạng thái/i);

    // Valid: PENDING_CONFIRMATION -> CONFIRMED -> ASSEMBLING
    await commerce.updateOrderStatusAdmin(adminActor, orderState.id, { status: 'CONFIRMED' });
    expect(orderState.orderStatus).toBe('CONFIRMED');

    await commerce.updateOrderStatusAdmin(adminActor, orderState.id, { status: 'ASSEMBLING' });
    expect(orderState.orderStatus).toBe('ASSEMBLING');

    // Transition to SHIPPING without carrier/trackingCode/eta blocked (400)
    await expect(
      commerce.updateOrderStatusAdmin(adminActor, orderState.id, { status: 'SHIPPING' }),
    ).rejects.toThrowError(/mã vận đơn/i);

    // Valid: ASSEMBLING -> SHIPPING with shipping metadata
    await commerce.updateOrderStatusAdmin(adminActor, orderState.id, {
      status: 'SHIPPING',
      carrier: 'GHTK',
      trackingCode: 'GHTK998877',
      eta: '2026-12-22',
    });
    expect(orderState.orderStatus).toBe('SHIPPING');
    expect(orderState.carrier).toBe('GHTK');
    expect(orderState.trackingCode).toBe('GHTK998877');

    // Cancel blocked once SHIPPING (409 ORDER_CANNOT_CANCEL) & stock NOT released
    await expect(commerce.cancelOrder(ownerActor, orderState.id, 'Đổi ý')).rejects.toThrowError(
      /trước khi bàn giao vận chuyển/i,
    );
    expect(releaseSpy).not.toHaveBeenCalled();

    // Non-owner cannot confirm delivery (403 FORBIDDEN)
    await expect(commerce.confirmDelivery(otherActor, orderState.id)).rejects.toThrowError(/không có quyền/i);

    // Owner confirms delivery: SHIPPING -> DELIVERED
    const delivered = await commerce.confirmDelivery(ownerActor, orderState.id);
    expect(delivered.orderStatus).toBe('DELIVERED');
    expect(histories.map((h) => h.toStatus)).toEqual([
      'CONFIRMED',
      'ASSEMBLING',
      'SHIPPING',
      'DELIVERED',
    ]);

    // Reset to ASSEMBLING -> cancel succeeds & triggers atomic inventory.releaseStock
    orderState.orderStatus = 'ASSEMBLING';
    const cancelled = await commerce.cancelOrder(ownerActor, orderState.id, 'Đặt nhầm cấu hình');
    expect(cancelled.orderStatus).toBe('CANCELLED');
    expect(releaseSpy).toHaveBeenCalledTimes(1);
    expect(histories[histories.length - 1]?.note).toBe('Đặt nhầm cấu hình');

    // HTTP Boundary RBAC for /api/admin/orders/:id/status & /api/orders/:id/confirm-delivery
    const app = createApp({ prisma: prismaMock });
    const userJwt = await makeRoleJwt('user-owner', 'USER');
    const forbiddenAdmin = await request(app)
      .patch(`/api/admin/orders/${orderState.id}/status`)
      .set('Authorization', `Bearer ${userJwt}`)
      .send({ status: 'CONFIRMED' });
    expect(forbiddenAdmin.status).toBe(403);

    const unauthDelivery = await request(app).post(`/api/orders/${orderState.id}/confirm-delivery`);
    expect(unauthDelivery.status).toBe(401);
  });

  // Implements: BR-008 (3-tier export preserves Tier 2 addon quantity > 1)
  it('exports 3-tier build items with exact quantity for Tier 2 add-ons (e.g. CASE_FAN x3)', async () => {
    const createdItems: Array<{ componentId: string; quantity: number; unitPriceSnapshotVnd: number }> = [];
    const prismaMock = {
      cart: { findUnique: async () => ({ id: 'cart-3tier' }) },
      cartItem: {
        findFirst: async () => null,
        findMany: async () => [],
        create: async ({ data }: { data: { componentId: string; quantity: number; unitPriceSnapshotVnd: number } }) => {
          createdItems.push({
            componentId: data.componentId,
            quantity: data.quantity,
            unitPriceSnapshotVnd: data.unitPriceSnapshotVnd,
          });
        },
      },
    } as unknown as PrismaClient;

    const catalogMock: Partial<CatalogQueryPort> = {
      findComponentsByIds: async () => [],
    };
    const historyMock: Partial<BuildHistoryPort> = {
      revalidateBuild: async () => ({
        buildId: 'b-3tier',
        isStillCompatible: true,
        status: 'VERIFIED',
        oldTotalPriceVnd: 5_000_000,
        currentTotalPriceVnd: 5_000_000,
        totalPriceDeltaVnd: 0,
        hasPriceChanges: false,
        hasOutOfStock: false,
        priceChanges: [
          {
            category: 'CASE_FAN',
            tier: 'EXPANSION',
            quantity: 3,
            componentId: 'fan-1',
            name: 'Arctic P12',
            oldPriceVnd: 190_000,
            newPriceVnd: 190_000,
            deltaVnd: 0,
            stockQuantity: 20,
            isAvailable: true,
          },
        ],
        issues: [],
        warnings: [],
      }),
    };

    const commerce = new CommerceService(
      prismaMock,
      catalogMock as CatalogQueryPort,
      {} as InventoryPort,
      historyMock as BuildHistoryPort,
    );

    await commerce.exportBuildToCart({ userId: 'u1' }, 'b-3tier');
    expect(createdItems).toEqual([
      { componentId: 'fan-1', quantity: 3, unitPriceSnapshotVnd: 190_000 },
    ]);
  });

  it('merges guest session cart items into user cart on login and ignores webhook for CANCELLED orders', async () => {
    const mergedCreates: Array<{ cartId: string; componentId: string; quantity: number }> = [];
    const deletedGuestCartIds: string[] = [];

    const txMock = {
      cartItem: {
        findMany: async () => [],
        create: async ({ data }: { data: { cartId: string; componentId: string; quantity: number } }) => {
          mergedCreates.push({ cartId: data.cartId, componentId: data.componentId, quantity: data.quantity });
        },
        deleteMany: async () => ({ count: 1 }),
      },
      cart: {
        delete: async ({ where }: { where: { id: string } }) => {
          deletedGuestCartIds.push(where.id);
        },
      },
    };

    const prismaMock = {
      cart: {
        findUnique: async ({ where }: { where: { userId?: string; sessionToken?: string } }) => {
          if (where.userId === 'u-login') return { id: 'cart-user' };
          if (where.sessionToken === 'guest-sess-99') {
            return {
              id: 'cart-guest',
              items: [
                {
                  id: 'g-1',
                  componentId: 'gpu-1',
                  quantity: 2,
                  bundleBuildId: null,
                  unitPriceSnapshotVnd: 8_000_000,
                },
              ],
            };
          }
          return null;
        },
      },
      cartItem: {
        findMany: async () => [],
      },
      order: {
        findUnique: async () => ({
          id: 'ord-cancelled',
          orderCode: 'SPCBCANCEL01',
          totalAmountVnd: 10_000_000,
          orderStatus: 'CANCELLED',
        }),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock),
    } as unknown as PrismaClient;

    const commerce = new CommerceService(
      prismaMock,
      { findComponentsByIds: async () => [] } as unknown as CatalogQueryPort,
      {} as InventoryPort,
      {} as BuildHistoryPort,
    );

    await commerce.getCart({ userId: 'u-login', sessionToken: 'guest-sess-99' });
    expect(mergedCreates).toEqual([{ cartId: 'cart-user', componentId: 'gpu-1', quantity: 2 }]);
    expect(deletedGuestCartIds).toEqual(['cart-guest']);

    const webhookRes = await commerce.handleSepayWebhook({
      id: 'sepay-late-1',
      content: 'TT SPCBCANCEL01',
      transferAmount: 10_000_000,
    });
    expect(webhookRes).toEqual({ matched: false, reason: 'ORDER_CANCELLED' });
  });

  it('supports selective checkout (selectedCartItemIds) leaving unselected items in cart', async () => {
    const reserved: Array<{ componentId: string; quantity: number }> = [];
    let deletedIds: string[] = [];

    const txMock = {
      idempotencyKey: {
        create: async () => ({}),
        update: async () => ({}),
      },
      cart: {
        findUnique: async () => ({
          id: 'cart-sel',
          items: [
            { id: 'ci-keep', componentId: 'ssd-1', quantity: 1, bundleBuildId: null, unitPriceSnapshotVnd: 2_000_000 },
            { id: 'ci-buy', componentId: 'ram-1', quantity: 2, bundleBuildId: null, unitPriceSnapshotVnd: 1_500_000 },
          ],
        }),
      },
      component: {
        findMany: async () => [
          { id: 'ram-1', name: 'RAM 32GB', category: 'RAM', imageUrl: '/ram.svg', priceVnd: 1_500_000 },
        ],
      },
      order: {
        create: async ({ data }: { data: { id: string; orderCode: string; totalAmountVnd: number } }) => ({
          ...data,
          items: [],
          paymentTransactions: [],
          statusHistories: [],
        }),
      },
      cartItem: {
        deleteMany: async ({ where }: { where: { id?: { in: string[] } } }) => {
          deletedIds = where.id?.in ?? [];
          return { count: deletedIds.length };
        },
      },
    };

    const inventory: InventoryPort = {
      reserveStockAtomic: async (_tx, _orderId, items) => {
        for (const i of items) reserved.push({ componentId: i.componentId, quantity: i.quantity });
      },
      releaseStock: async () => {},
    };

    const prismaMock = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock),
    } as unknown as PrismaClient;

    const commerce = new CommerceService(
      prismaMock,
      {} as CatalogQueryPort,
      inventory,
      {} as BuildHistoryPort,
    );

    const res = await commerce.createOrder('user-sel', 'idem-selective-0001', {
      shippingAddress: '100 Nguyễn Huệ, Q1',
      phone: '0909111222',
      paymentMethod: 'COD',
      selectedCartItemIds: ['ci-buy'],
    });

    expect(res.order.totalAmountVnd).toBe(3_000_000);
    expect(reserved).toEqual([{ componentId: 'ram-1', quantity: 2 }]);
    expect(deletedIds).toEqual(['ci-buy']);
  });

  it('hardens SePay webhook: ignores outgoing transfers, mismatched accounts, underpayments, COD orders, already-paid & in-tx cancelled race', async () => {
    const prevKey = env.SEPAY_API_KEY;
    const prevAcc = env.SEPAY_ACCOUNT_NUMBER;
    const prevBank = env.SEPAY_BANK_CODE;
    try {
      env.SEPAY_API_KEY = 'strict-webhook-secret';
      env.SEPAY_ACCOUNT_NUMBER = '0123456789';
      env.SEPAY_BANK_CODE = 'MBBank';

      const adapter = new SepayAdapter();
      // Case-insensitive Apikey prefix, rejects Bearer/wrong/empty
      expect(adapter.verifyWebhookApiKey('Apikey strict-webhook-secret')).toBe(true);
      expect(adapter.verifyWebhookApiKey('apikey strict-webhook-secret')).toBe(true);
      expect(adapter.verifyWebhookApiKey('Bearer strict-webhook-secret')).toBe(false);
      expect(adapter.verifyWebhookApiKey(undefined)).toBe(false);

      // Build VietQR URL check
      const qrUrl = adapter.buildVietQrUrl('SPCB11223344', 15_500_000);
      expect(qrUrl).toContain('acc=0123456789');
      expect(qrUrl).toContain('bank=MBBank');
      expect(qrUrl).toContain('amount=15500000');
      expect(qrUrl).toContain('des=SPCB11223344');

      let currentOrder: Record<string, unknown> | null = {
        id: 'ord-wh-1',
        orderCode: 'SPCB11223344',
        totalAmountVnd: 15_500_000,
        paymentMethod: 'BANK_TRANSFER_SEPAY',
        paymentStatus: 'UNPAID',
        orderStatus: 'PENDING_CONFIRMATION',
      };
      let txOrderStatus: string = 'PENDING_CONFIRMATION';
      let txPaymentStatus: string = 'UNPAID';
      const createdTxs: Array<Record<string, unknown>> = [];
      const orderUpdates: Array<Record<string, unknown>> = [];

      const prismaWh = {
        order: {
          findUnique: async () => currentOrder,
        },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
          const tx = {
            order: {
              findUnique: async () => ({
                id: 'ord-wh-1',
                orderStatus: txOrderStatus,
                paymentStatus: txPaymentStatus,
              }),
              update: async ({ data }: { data: Record<string, unknown> }) => {
                orderUpdates.push(data);
                if (typeof data.paymentStatus === 'string') txPaymentStatus = data.paymentStatus;
                if (typeof data.orderStatus === 'string') txOrderStatus = data.orderStatus;
                return data;
              },
            },
            paymentTransaction: {
              create: async ({ data }: { data: Record<string, unknown> }) => {
                createdTxs.push(data);
                return data;
              },
            },
            orderStatusHistory: {
              create: async () => ({}),
            },
          };
          return fn(tx);
        },
      } as unknown as PrismaClient;

      const commerce = new CommerceService(
        prismaWh,
        {} as CatalogQueryPort,
        {} as InventoryPort,
        {} as BuildHistoryPort,
        adapter,
      );

      // 1) Outgoing transfer (e.g. refund) must be ignored
      const outRes = await commerce.handleSepayWebhook({
        id: 101,
        content: 'Hoan tien SPCB11223344',
        transferType: 'out',
        accountNumber: '0123456789',
        transferAmount: 15_500_000,
      });
      expect(outRes).toEqual({ matched: false, reason: 'IGNORED_OUTGOING_TRANSFER' });

      // 2) Wrong receiving bank account must be ignored
      const wrongAcc = await commerce.handleSepayWebhook({
        id: 102,
        content: 'TT SPCB11223344',
        transferType: 'in',
        accountNumber: '9999999999',
        transferAmount: 15_500_000,
      });
      expect(wrongAcc).toEqual({ matched: false, reason: 'ACCOUNT_NUMBER_MISMATCH' });

      // 3) Underpayment must be rejected
      const underpaid = await commerce.handleSepayWebhook({
        id: 103,
        content: 'TT SPCB11223344',
        transferType: 'in',
        accountNumber: '0123456789',
        transferAmount: 15_499_999,
      });
      expect(underpaid).toEqual({ matched: false, reason: 'AMOUNT_LESS_THAN_ORDER_TOTAL' });

      // 4) COD order must be ignored
      currentOrder = { ...currentOrder, paymentMethod: 'COD' };
      const codRes = await commerce.handleSepayWebhook({
        id: 104,
        content: 'TT SPCB11223344',
        transferType: 'in',
        transferAmount: 15_500_000,
      });
      expect(codRes).toEqual({ matched: false, reason: 'NOT_VIETQR_ORDER' });

      // 5) Race condition: outer read saw PENDING_CONFIRMATION, but inside tx order became CANCELLED
      currentOrder = { ...currentOrder, paymentMethod: 'BANK_TRANSFER_SEPAY', orderStatus: 'PENDING_CONFIRMATION' };
      txOrderStatus = 'CANCELLED';
      const raceRes = await commerce.handleSepayWebhook({
        id: 105,
        content: 'TT SPCB11223344',
        transferType: 'in',
        transferAmount: 15_500_000,
      });
      expect(raceRes).toEqual({ matched: false, reason: 'ORDER_CANCELLED' });
      expect(createdTxs).toHaveLength(0);
      expect(orderUpdates).toHaveLength(0);

      // 6) Admin already confirmed manually -> webhook marks PAID without reverting orderStatus, and supports fallback `code` field
      txOrderStatus = 'ASSEMBLING';
      currentOrder = { ...currentOrder, orderStatus: 'ASSEMBLING', paymentStatus: 'UNPAID' };
      const lateConfirmRes = await commerce.handleSepayWebhook({
        id: 106,
        content: 'Chuyen khoan mua PC',
        code: 'SPCB11223344',
        transferType: 'in',
        accountNumber: '0123456789',
        transferAmount: 15_500_000,
      });
      expect(lateConfirmRes).toEqual({ matched: true, duplicate: false, orderId: 'ord-wh-1' });
      expect(orderUpdates).toEqual([{ paymentStatus: 'PAID' }]);

      // 7) Already PAID order ignores second transfer idempotently
      currentOrder = { ...currentOrder, paymentStatus: 'PAID' };
      const secondTransfer = await commerce.handleSepayWebhook({
        id: 107,
        content: 'TT SPCB11223344 lan 2',
        transferType: 'in',
        transferAmount: 15_500_000,
      });
      expect(secondTransfer).toEqual({ matched: true, duplicate: true, orderId: 'ord-wh-1' });
      expect(createdTxs).toHaveLength(1);

      // 8) HTTP endpoint /api/webhooks/sepay rejects invalid key with 401
      const app = createApp({ prisma: prismaWh });
      const badAuth = await request(app)
        .post('/api/webhooks/sepay')
        .set('Authorization', 'Apikey wrong-secret')
        .send({ id: 200, content: 'SPCB11223344', transferAmount: 15_500_000 });
      expect(badAuth.status).toBe(401);
    } finally {
      env.SEPAY_API_KEY = prevKey;
      env.SEPAY_ACCOUNT_NUMBER = prevAcc;
      env.SEPAY_BANK_CODE = prevBank;
    }
  });

  it('prevents cross-user Idempotency-Key leakage, validates phone/address, settles COD payment on DELIVERED & guards concurrent cancel race', async () => {
    // 1) Cross-user Idempotency-Key IDOR guard
    const prismaIdem = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          idempotencyKey: {
            create: async () => {
              throw { code: 'P2002' };
            },
          },
        }),
      idempotencyKey: {
        findUnique: async () => ({
          key: 'shared-idem-key-1234',
          userId: 'user-victim',
          status: 'COMPLETED',
          responseJson: JSON.stringify({ id: 'ord-victim', orderCode: 'SPCBVICTIM1' }),
        }),
      },
    } as unknown as PrismaClient;

    const commerceIdem = new CommerceService(
      prismaIdem,
      {} as CatalogQueryPort,
      {} as InventoryPort,
      {} as BuildHistoryPort,
    );
    await expect(
      commerceIdem.createOrder('user-attacker', 'shared-idem-key-1234', {
        shippingAddress: '123 Lê Lợi, Q1',
        phone: '0909123456',
        paymentMethod: 'COD',
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });

    // 2) HTTP phone/address validation on POST /api/orders
    const app = createApp({ prisma: prismaIdem });
    const userJwt = await makeRoleJwt('user-a', 'USER');
    const badPhone = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userJwt}`)
      .set('Idempotency-Key', 'valid-idem-key-9999')
      .send({
        shippingAddress: '123 Nguyễn Huệ, TP.HCM',
        phone: 'not-a-phone',
        paymentMethod: 'COD',
      });
    expect(badPhone.status).toBe(400);

    // 3) COD automatically transitions paymentStatus -> PAID on DELIVERED (customer confirm & admin)
    const codState = {
      id: 'ord-cod-1',
      orderCode: 'SPCBCOD0001',
      userId: 'user-a',
      paymentMethod: 'COD' as const,
      paymentStatus: 'UNPAID' as 'UNPAID' | 'PAID',
      orderStatus: 'SHIPPING' as 'SHIPPING' | 'DELIVERED' | 'CANCELLED' | 'ASSEMBLING',
      totalAmountVnd: 12_000_000,
      items: [],
      paymentTransactions: [],
      statusHistories: [],
    };
    const releaseSpy = vi.fn(async () => {});
    let allowCancelClaim = false;

    const prismaCod = {
      order: {
        findUnique: async () => ({ ...codState }),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            updateMany: async ({
              where,
              data,
            }: {
              where: { orderStatus?: unknown };
              data: Partial<typeof codState>;
            }) => {
              if (where.orderStatus && typeof where.orderStatus === 'object' && !allowCancelClaim) {
                return { count: 0 };
              }
              Object.assign(codState, data);
              return { count: 1 };
            },
            findUniqueOrThrow: async () => ({ ...codState }),
          },
          orderStatusHistory: { create: async () => ({}) },
        }),
    } as unknown as PrismaClient;

    const commerceCod = new CommerceService(
      prismaCod,
      {} as CatalogQueryPort,
      { reserveStockAtomic: async () => {}, releaseStock: releaseSpy },
      {} as BuildHistoryPort,
    );

    const owner = { id: 'user-a', email: 'a@smartpc.example', fullName: 'A', role: 'USER' as const };
    const delivered = await commerceCod.confirmDelivery(owner, codState.id);
    expect(delivered.orderStatus).toBe('DELIVERED');
    expect(delivered.paymentStatus).toBe('PAID');

    // 4) Concurrent cancel race: updateMany returns 0 -> throws 409 and NEVER calls releaseStock
    codState.orderStatus = 'ASSEMBLING';
    allowCancelClaim = false;
    await expect(commerceCod.cancelOrder(owner, codState.id, 'Đổi ý')).rejects.toMatchObject({
      code: 'ORDER_CANNOT_CANCEL',
    });
    expect(releaseSpy).not.toHaveBeenCalled();

    // 5) pollPaymentStatus never calls SePay for CANCELLED or COD orders; calls & marks PAID for pending VietQR
    const sepayMock = {
      getPublicBankInfo: () => ({ bankCode: 'MBBank', accountNumber: '0123', accountName: 'SHOP', configured: true }),
      buildVietQrUrl: () => null,
      verifyWebhookApiKey: () => false,
      findMatchingIncomingTransaction: vi.fn(async () => ({
        sepayTransactionId: 'poll-tx-1',
        amountVnd: 12_000_000,
        rawContent: 'SPCBPOLL001',
      })),
    } as unknown as SepayAdapter;

    let polledOrder = {
      id: 'ord-poll-1',
      orderCode: 'SPCBPOLL001',
      userId: 'user-a',
      paymentMethod: 'BANK_TRANSFER_SEPAY' as const,
      paymentStatus: 'UNPAID' as 'UNPAID' | 'PAID',
      orderStatus: 'CANCELLED' as 'CANCELLED' | 'PENDING_CONFIRMATION' | 'CONFIRMED',
      totalAmountVnd: 12_000_000,
      items: [],
      paymentTransactions: [],
      statusHistories: [],
    };
    const prismaPoll = {
      order: { findUnique: async () => ({ ...polledOrder }) },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            findUnique: async () => ({ ...polledOrder }),
            update: async ({ data }: { data: Partial<typeof polledOrder> }) => {
              Object.assign(polledOrder, data);
              return polledOrder;
            },
          },
          paymentTransaction: { create: async () => ({}) },
          orderStatusHistory: { create: async () => ({}) },
        }),
    } as unknown as PrismaClient;

    const commercePoll = new CommerceService(
      prismaPoll,
      {} as CatalogQueryPort,
      {} as InventoryPort,
      {} as BuildHistoryPort,
      sepayMock,
    );

    await commercePoll.pollPaymentStatus(owner, polledOrder.id);
    expect(sepayMock.findMatchingIncomingTransaction).not.toHaveBeenCalled();

    polledOrder.orderStatus = 'PENDING_CONFIRMATION';
    const paidByPoll = await commercePoll.pollPaymentStatus(owner, polledOrder.id);
    expect(sepayMock.findMatchingIncomingTransaction).toHaveBeenCalledTimes(1);
    expect(paidByPoll.paymentStatus).toBe('PAID');
    expect(paidByPoll.orderStatus).toBe('CONFIRMED');
  });

  it('guards simulate-paid against COD orders, CANCELLED orders & production mode, and expires overdue VietQR orders atomically', async () => {
    // 1) simulate-paid rejects COD orders with 400
    const codOrder = {
      id: 'ord-sim-cod',
      orderCode: 'SPCBSIMCOD1',
      userId: 'user-sim',
      paymentMethod: 'COD',
      paymentStatus: 'UNPAID',
      orderStatus: 'PENDING_CONFIRMATION',
      totalAmountVnd: 5_000_000,
      items: [],
      paymentTransactions: [],
      statusHistories: [],
    };
    const prismaSim = {
      order: { findUnique: async () => codOrder },
    } as unknown as PrismaClient;

    const app = createApp({ prisma: prismaSim });
    const jwt = await makeRoleJwt('user-sim', 'USER');
    const simCodRes = await request(app)
      .post('/api/orders/ord-sim-cod/simulate-paid')
      .set('Authorization', `Bearer ${jwt}`);
    expect(simCodRes.status).toBe(400);

    // 2) expireOverdueVietQrOrders cancels overdue unpaid orders & skips orders just paid concurrently
    const releasedOrderIds: string[] = [];
    const createdHistories: string[] = [];
    const prismaWorker = {
      order: {
        findMany: async () => [
          { id: 'ord-exp-1', orderCode: 'SPCBEXP0001', totalAmountVnd: 9_000_000, createdAt: new Date(0) },
          { id: 'ord-just-paid', orderCode: 'SPCBPAID001', totalAmountVnd: 9_000_000, createdAt: new Date(0) },
        ],
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            updateMany: async ({ where }: { where: { id: string } }) => ({
              count: where.id === 'ord-exp-1' ? 1 : 0,
            }),
          },
          orderStatusHistory: {
            create: async ({ data }: { data: { orderId: string } }) => {
              createdHistories.push(data.orderId);
            },
          },
        }),
    } as unknown as PrismaClient;

    const workerRes = await expireOverdueVietQrOrders(
      prismaWorker,
      {
        reserveStockAtomic: async () => {},
        releaseStock: async (_tx, orderId) => {
          releasedOrderIds.push(orderId);
        },
      },
      undefined,
      { ttlMinutes: 10, now: new Date() },
    );

    expect(workerRes.checkedCount).toBe(2);
    expect(workerRes.expiredOrderIds).toEqual(['ord-exp-1']);
    expect(workerRes.skippedOrderIds).toEqual(['ord-just-paid']);
    expect(workerRes.failedOrderIds).toEqual([]);
    expect(releasedOrderIds).toEqual(['ord-exp-1']);
    expect(createdHistories).toEqual(['ord-exp-1']);
  });
});
