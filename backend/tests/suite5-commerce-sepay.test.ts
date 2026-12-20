import { describe, expect, it, vi } from 'vitest';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { BuildHistoryPort } from '../src/modules/buildHistory/contracts/index.js';
import type { CatalogQueryPort, InventoryPort } from '../src/modules/catalog/contracts/index.js';
import { CommerceService, SepayAdapter } from '../src/modules/commerce/index.js';
import { ConflictAppError } from '../src/shared/errors/app-error.js';
import { env } from '../src/shared/infrastructure/env.js';

describe('Suite 5: Commerce ACID Stock, Export Revalidate & SePay Idempotency', () => {
  it('retries a concurrent upgrade write and preserves the item already added', async () => {
    const part = { id: 'gpu', isActive: true, stockQuantity: 1, priceVnd: 3000000 };
    const row = { id: 'item', componentId: part.id, quantity: 1, bundleBuildId: null };
    const create = vi.fn();
    const transaction = vi.fn()
      .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('Write conflict', {
        code: 'P2034', clientVersion: 'test',
      }))
      .mockImplementationOnce(async callback => callback({
        cartItem: { findMany: async () => [row], create },
      }));
    const prisma = {
      cart: { findUnique: async () => ({ id: 'cart' }) },
      cartItem: { findMany: async () => [row] },
      $transaction: transaction,
    } as unknown as PrismaClient;
    const catalog = { findComponentsByIds: async () => [part] } as unknown as CatalogQueryPort;
    const service = new CommerceService(prisma, catalog, {} as InventoryPort, {} as BuildHistoryPort);

    const result = await service.addUpgrade({ userId: 'test' }, [{ componentId: part.id, priceVnd: part.priceVnd }]);

    expect(transaction).toHaveBeenCalledTimes(2);
    expect(create).not.toHaveBeenCalled();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.quantity).toBe(1);
  });

  it('rejects duplicate, stale or unavailable upgrade items before touching a cart', async () => {
    const item = { componentId: 'gpu', priceVnd: 3000000 };
    const part = { id: 'gpu', isActive: true, stockQuantity: 1, priceVnd: item.priceVnd };
    const catalog = { findComponentsByIds: async () => [part] } as unknown as CatalogQueryPort;
    const service = new CommerceService({} as PrismaClient, catalog, {} as InventoryPort, {} as BuildHistoryPort);
    const owner = { userId: 'test' };
    await expect(service.addUpgrade(owner, [item,item])).rejects.toMatchObject({ code: 'DUPLICATE_PART' });
    await expect(service.addUpgrade(owner, [{ ...item, priceVnd: 1 }])).rejects.toMatchObject({ code: 'UPGRADE_CHANGED' });
    part.stockQuantity = 0;
    await expect(service.addUpgrade(owner, [item])).rejects.toMatchObject({ code: 'UPGRADE_CHANGED' });
  });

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
});
