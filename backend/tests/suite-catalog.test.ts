import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import type { PrismaClient } from '@prisma/client';
import { env } from '../src/shared/infrastructure/env.js';
import { createApp } from '../src/app.js';
import {
  BenchmarkResolverService,
  CatalogSourceAdapter,
  PrismaCatalogRepository,
  SpecExtractorService,
  deterministicExtractSpec,
  parseCatalogCsv,
} from '../src/modules/catalog/index.js';
import { SEED_COMPONENTS } from '../prisma/catalog-data.js';

async function makeJwt(id: string, role: 'USER' | 'ADMIN') {
  return new SignJWT({ email: `${id}@smartpc.example`, fullName: id, role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
}

function makeFakeComponentRow(overrides: Record<string, unknown> = {}) {
  const now = new Date();
  return {
    id: 'comp-1',
    externalSku: 'CPU-TEST-1',
    name: 'Test CPU',
    brand: 'Intel',
    category: 'CPU',
    slotGroup: 'CORE',
    priceVnd: 3_000_000,
    stockQuantity: 10,
    imageUrl: '/assets/parts/cpu.svg',
    colorTheme: 'BLACK',
    isActive: true,
    specVerified: false,
    specSource: 'Test',
    priceSyncedAt: now,
    socket: null,
    tdpWatts: null,
    ramType: null,
    ramSlots: null,
    ramSticks: null,
    ramCapacityGb: null,
    ramSpeedMhz: null,
    casLatency: null,
    isEcc: null,
    formFactor: null,
    supportedFormFactors: [],
    psuWattage: null,
    psuEfficiency: null,
    pcie8PinCount: null,
    has12vhpwr: null,
    eps8PinCount: null,
    gpuLengthMm: null,
    maxGpuLengthMm: null,
    vramGb: null,
    coolerType: null,
    coolerHeightMm: null,
    maxCoolerHeightMm: null,
    radiatorSizeMm: null,
    supportedRadiatorSizesMm: [],
    supportedSockets: [],
    ssdCapacityGb: null,
    ssdInterface: null,
    hasIntegratedGpu: null,
    igpuBenchmarkScore: null,
    driveBays35: null,
    maxFans120mm: null,
    availablePcieSlots: null,
    hasIntegratedWifi: null,
    hddCapacityGb: null,
    fanSizeMm: null,
    expansionType: null,
    screenSizeInch: null,
    resolution: null,
    refreshRateHz: null,
    panelType: null,
    srgbCoverage: null,
    benchmarkScore: null,
    benchmarkSource: null,
    benchmarkVersion: null,
    benchmarkProfileJson: null,
    isEstimated: false,
    estimationMethod: null,
    referenceComponentId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createInMemoryCatalogPrisma(initialRows: ReturnType<typeof makeFakeComponentRow>[] = []) {
  const rows = new Map(initialRows.map((r) => [r.id, { ...r }]));
  const reservations = new Map<
    string,
    { id: string; orderId: string; componentId: string; quantity: number; status: string; createdAt: Date }
  >();
  const auditLogs: Array<Record<string, unknown>> = [];
  let seq = 1;

  const client = {
    component: {
      findMany: async ({ where }: { where?: Record<string, unknown> }) => {
        return [...rows.values()].filter((row) => {
          if (!where) return true;
          if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
          if (where.category !== undefined) {
            if (typeof where.category === 'object' && where.category && 'in' in where.category) {
              const allowed = (where.category as { in: string[] }).in;
              if (!allowed.includes(row.category)) return false;
            } else if (row.category !== where.category) {
              return false;
            }
          }
          if (where.slotGroup !== undefined && row.slotGroup !== where.slotGroup) return false;
          if (where.specVerified !== undefined && row.specVerified !== where.specVerified) return false;
          if (where.isEstimated !== undefined && row.isEstimated !== where.isEstimated) return false;
          if (
            where.benchmarkScore &&
            typeof where.benchmarkScore === 'object' &&
            'not' in where.benchmarkScore &&
            (where.benchmarkScore as { not: null }).not === null &&
            row.benchmarkScore === null
          ) {
            return false;
          }
          if (where.brand && typeof where.brand === 'object' && 'equals' in where.brand) {
            const target = String((where.brand as { equals: string }).equals).toLowerCase();
            if (row.brand.toLowerCase() !== target) return false;
          }
          if (where.stockQuantity && typeof where.stockQuantity === 'object' && 'gt' in where.stockQuantity) {
            if (!(row.stockQuantity > Number((where.stockQuantity as { gt: number }).gt))) return false;
          }
          if (where.priceVnd && typeof where.priceVnd === 'object') {
            const pv = where.priceVnd as { gte?: number; lte?: number };
            if (pv.gte !== undefined && row.priceVnd < pv.gte) return false;
            if (pv.lte !== undefined && row.priceVnd > pv.lte) return false;
          }
          if (where.id && typeof where.id === 'object' && 'in' in where.id) {
            const ids = (where.id as { in: string[] }).in;
            if (!ids.includes(row.id)) return false;
          }
          if (Array.isArray(where.OR)) {
            const matched = where.OR.some((clause: Record<string, { contains: string }>) => {
              const key = Object.keys(clause)[0]!;
              const needle = clause[key]!.contains.toLowerCase();
              const val = String((row as Record<string, unknown>)[key] ?? '').toLowerCase();
              return val.includes(needle);
            });
            if (!matched) return false;
          }
          return true;
        });
      },
      findUnique: async ({ where }: { where: { id?: string; externalSku?: string } }) => {
        if (where.id) return rows.get(where.id) ?? null;
        if (where.externalSku) {
          return [...rows.values()].find((r) => r.externalSku === where.externalSku) ?? null;
        }
        return null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const id = `comp-${seq++}`;
        const row = makeFakeComponentRow({ ...data, id });
        rows.set(id, row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const existing = rows.get(where.id);
        if (!existing) throw new Error('NOT_FOUND');
        const next: Record<string, unknown> = { ...existing };
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in v) {
            next[k] = Number(existing[k as keyof typeof existing]) + Number((v as { increment: number }).increment);
          } else if (v && typeof v === 'object' && 'decrement' in v) {
            next[k] = Number(existing[k as keyof typeof existing]) - Number((v as { decrement: number }).decrement);
          } else {
            next[k] = v;
          }
        }
        const updated = next as ReturnType<typeof makeFakeComponentRow>;
        rows.set(where.id, updated);
        return updated;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; isActive?: boolean; stockQuantity?: { gte?: number } };
        data: { stockQuantity?: { decrement?: number; increment?: number } };
      }) => {
        const row = rows.get(where.id);
        if (!row) return { count: 0 };
        if (where.isActive !== undefined && row.isActive !== where.isActive) return { count: 0 };
        if (where.stockQuantity?.gte !== undefined && row.stockQuantity < where.stockQuantity.gte) {
          return { count: 0 };
        }
        if (data.stockQuantity?.decrement !== undefined) {
          row.stockQuantity -= data.stockQuantity.decrement;
        }
        if (data.stockQuantity?.increment !== undefined) {
          row.stockQuantity += data.stockQuantity.increment;
        }
        return { count: 1 };
      },
    },
    stockReservation: {
      create: async ({ data }: { data: { orderId: string; componentId: string; quantity: number; status: string } }) => {
        const id = `res-${seq++}`;
        const row = { id, ...data, createdAt: new Date() };
        reservations.set(id, row);
        return row;
      },
      findMany: async ({ where }: { where: { orderId?: string; status?: string } }) => {
        return [...reservations.values()].filter((r) => {
          if (where.orderId !== undefined && r.orderId !== where.orderId) return false;
          if (where.status !== undefined && r.status !== where.status) return false;
          return true;
        });
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; status?: string };
        data: { status: string };
      }) => {
        const row = reservations.get(where.id);
        if (!row) return { count: 0 };
        if (where.status !== undefined && row.status !== where.status) return { count: 0 };
        row.status = data.status;
        return { count: 1 };
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return data;
      },
    },
    workload: {
      findUnique: async () => null,
      findMany: async () => [],
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(client),
  };

  return { prisma: client as unknown as PrismaClient, rows, reservations, auditLogs };
}

describe('Sub-module catalog (Member 2): Seed, Query, Import JSON/CSV, Extractor, RBAC & ACID Stock', () => {
  it('ensures official 3-tier SEED_COMPONENTS has zero -TMP SKUs, unique SKUs, and explicit CPU hasIntegratedGpu', () => {
    const skus = SEED_COMPONENTS.map((c) => c.externalSku);
    expect(new Set(skus).size).toBe(skus.length);
    expect(skus.some((s) => s.includes('-TMP'))).toBe(false);

    const cpus = SEED_COMPONENTS.filter((c) => c.category === 'CPU');
    expect(cpus.length).toBeGreaterThanOrEqual(8);
    for (const cpu of cpus) {
      expect(typeof cpu.hasIntegratedGpu).toBe('boolean');
    }
    expect(SEED_COMPONENTS.some((c) => c.slotGroup === 'EXPANSION')).toBe(true);
    expect(SEED_COMPONENTS.some((c) => c.slotGroup === 'PERIPHERAL')).toBe(true);
  });

  it('maps every SEED_COMPONENTS entry to an existing non-empty local Dark Studio .webp product image (225 SKUs = 15 x 15)', () => {
    const publicDir = path.resolve(process.cwd(), '..', 'frontend', 'public');
    expect(SEED_COMPONENTS.length).toBe(225);
    const counts = new Map<string, number>();
    for (const part of SEED_COMPONENTS) {
      counts.set(part.category, (counts.get(part.category) ?? 0) + 1);
      const expectedUrl = `/assets/parts/products/${part.externalSku.toLowerCase()}.webp`;
      expect(part.imageUrl).toBe(expectedUrl);
      const diskPath = path.join(publicDir, expectedUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing image file: ${diskPath}`).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(0);
    }
    expect(counts.size).toBe(15);
    for (const [cat, count] of counts.entries()) {
      expect(count, `Category ${cat} should have exactly 15 SKUs`).toBe(15);
    }
  });

  it('filters by tier/slotGroup, SKU search, price range, and restricts includeInactive to ADMIN only', async () => {
    const { prisma } = createInMemoryCatalogPrisma([
      makeFakeComponentRow({
        id: 'c-core',
        externalSku: 'CPU-INT-12400',
        name: 'Intel Core i5-12400',
        brand: 'Intel',
        category: 'CPU',
        slotGroup: 'CORE',
        priceVnd: 3_490_000,
        isActive: true,
      }),
      makeFakeComponentRow({
        id: 'c-exp',
        externalSku: 'HDD-WD-BLUE-2TB',
        name: 'WD Blue 2TB',
        brand: 'Western Digital',
        category: 'HDD',
        slotGroup: 'EXPANSION',
        priceVnd: 1_590_000,
        isActive: true,
      }),
      makeFakeComponentRow({
        id: 'c-hidden',
        externalSku: 'MON-OLD-01',
        name: 'Hidden Monitor',
        brand: 'LG',
        category: 'MONITOR',
        slotGroup: 'PERIPHERAL',
        priceVnd: 2_990_000,
        isActive: false,
      }),
    ]);
    const app = createApp({ prisma });
    const adminToken = await makeJwt('admin-1', 'ADMIN');
    const userToken = await makeJwt('user-1', 'USER');

    // Tier filter
    const tierRes = await request(app).get('/api/catalog/components?tier=EXPANSION');
    expect(tierRes.status).toBe(200);
    expect(tierRes.body.data.items.map((i: { id: string }) => i.id)).toEqual(['c-exp']);

    // Search by externalSku
    const skuRes = await request(app).get('/api/catalog/components?q=HDD-WD-BLUE');
    expect(skuRes.status).toBe(200);
    expect(skuRes.body.data.items.map((i: { id: string }) => i.id)).toEqual(['c-exp']);

    // Invalid price range -> 400
    const badRange = await request(app).get('/api/catalog/components?minPrice=5000000&maxPrice=1000000');
    expect(badRange.status).toBe(400);

    // Guest/User cannot see inactive items even with includeInactive=true
    const userInactive = await request(app)
      .get('/api/catalog/components?includeInactive=true')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userInactive.status).toBe(200);
    expect(userInactive.body.data.items.some((i: { id: string }) => i.id === 'c-hidden')).toBe(false);

    // Guest GET inactive by ID -> 404
    const guestDetailHidden = await request(app).get('/api/catalog/components/c-hidden');
    expect(guestDetailHidden.status).toBe(404);

    // Admin sees inactive items and inactive detail
    const adminInactive = await request(app)
      .get('/api/catalog/components?includeInactive=true')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminInactive.status).toBe(200);
    expect(adminInactive.body.data.items.some((i: { id: string }) => i.id === 'c-hidden')).toBe(true);

    const adminDetailHidden = await request(app)
      .get('/api/catalog/components/c-hidden')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDetailHidden.status).toBe(200);
    expect(adminDetailHidden.body.data.externalSku).toBe('MON-OLD-01');
  });

  it('enforces RBAC on Admin CRUD/soft-delete/import/extract-spec and rejects unsafe imageUrl & unknown fields', async () => {
    const { prisma, rows } = createInMemoryCatalogPrisma([]);
    const app = createApp({ prisma });
    const userToken = await makeJwt('user-1', 'USER');
    const adminToken = await makeJwt('admin-1', 'ADMIN');

    // Guest 401 & User 403
    expect((await request(app).delete('/api/catalog/components/comp-1')).status).toBe(401);
    expect(
      (await request(app).delete('/api/catalog/components/comp-1').set('Authorization', `Bearer ${userToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/catalog/import').set('Authorization', `Bearer ${userToken}`).send({})).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/catalog/extract-spec')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ rawSpecText: 'Socket AM5 65W', category: 'CPU' })
      ).status,
    ).toBe(403);

    // Reject javascript: imageUrl & unknown fields (.strict())
    const badImg = await request(app)
      .post('/api/catalog/components')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        externalSku: 'BAD-IMG',
        name: 'Bad Img',
        brand: 'Test',
        category: 'MONITOR',
        priceVnd: 2_000_000,
        imageUrl: 'javascript:alert(1)',
      });
    expect(badImg.status).toBe(400);

    const unknownField = await request(app)
      .post('/api/catalog/components')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        externalSku: 'EXTRA-FLD',
        name: 'Extra Field',
        brand: 'Test',
        category: 'MONITOR',
        priceVnd: 2_000_000,
        hackedFlag: true,
      });
    expect(unknownField.status).toBe(400);

    // Create Tier 3 MONITOR & verify canonical slotGroup + all peripheral fields persisted
    const createMon = await request(app)
      .post('/api/catalog/components')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        externalSku: 'MON-TEST-27QHD',
        name: 'Test Monitor 27" 2K',
        brand: 'LG',
        category: 'MONITOR',
        slotGroup: 'CORE', // adapter must normalize to PERIPHERAL
        priceVnd: 5_990_000,
        stockQuantity: 10,
        imageUrl: '/assets/parts/case.svg',
        specVerified: true,
        screenSizeInch: 27,
        resolution: '2K',
        refreshRateHz: 180,
        panelType: 'IPS',
        srgbCoverage: 99,
      });
    expect(createMon.status).toBe(201);
    expect(createMon.body.data.created).toBe(1);

    const createdRow = [...rows.values()][0]!;
    expect(createdRow.slotGroup).toBe('PERIPHERAL');
    expect(createdRow.screenSizeInch).toBe(27);
    expect(createdRow.resolution).toBe('2K');
    expect(createdRow.refreshRateHz).toBe(180);
    expect(createdRow.panelType).toBe('IPS');
    expect(createdRow.srgbCoverage).toBe(99);

    // Soft delete keeps DB record & sets isActive = false
    const delRes = await request(app)
      .delete(`/api/catalog/components/${createdRow.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ id: createdRow.id, isActive: false });
    expect(rows.get(createdRow.id)?.isActive).toBe(false);

    // Restore via PATCH { isActive: true }
    const restoreRes = await request(app)
      .patch(`/api/catalog/components/${createdRow.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.isActive).toBe(true);
  });

  it('imports JSON & CSV batches, maps Tier 2/3 & iGPU fields, and protects admin-verified specs', async () => {
    const { prisma, rows } = createInMemoryCatalogPrisma([
      makeFakeComponentRow({
        id: 'cpu-verified',
        externalSku: 'CPU-VERIFIED-1',
        name: 'Verified CPU',
        brand: 'Intel',
        category: 'CPU',
        slotGroup: 'CORE',
        priceVnd: 4_000_000,
        stockQuantity: 5,
        socket: 'LGA1700',
        hasIntegratedGpu: true,
        igpuBenchmarkScore: 2200,
        specVerified: true,
      }),
    ]);
    const adapter = new CatalogSourceAdapter(prisma);

    // Unverified JSON upsert must NOT overwrite verified socket/hasIntegratedGpu
    const jsonRes = await adapter.importBatch({
      sourceName: 'Supplier Feed',
      items: [
        {
          externalSku: 'CPU-VERIFIED-1',
          name: 'Corrupted Name Attempt',
          brand: 'Intel',
          category: 'CPU',
          priceVnd: 3_790_000,
          stockQuantity: 20,
          imageUrl: '/assets/parts/cpu.svg',
          specVerified: false,
          socket: 'AM5',
          hasIntegratedGpu: false,
        },
        {
          externalSku: 'CASE-BAY-1',
          name: 'Airflow Case',
          brand: 'DeepCool',
          category: 'CASE',
          priceVnd: 1_290_000,
          stockQuantity: 8,
          imageUrl: '/assets/parts/case.svg',
          specVerified: true,
          supportedFormFactors: ['mATX', 'ITX'],
          driveBays35: 3,
          maxFans120mm: 7,
        },
      ],
    });
    expect(jsonRes).toEqual({
      sourceName: 'Supplier Feed',
      totalProcessed: 2,
      created: 1,
      updated: 1,
    });

    const verifiedAfter = rows.get('cpu-verified')!;
    expect(verifiedAfter.priceVnd).toBe(3_790_000);
    expect(verifiedAfter.stockQuantity).toBe(20);
    expect(verifiedAfter.socket).toBe('LGA1700');
    expect(verifiedAfter.hasIntegratedGpu).toBe(true);
    expect(verifiedAfter.name).toBe('Verified CPU');

    // CSV import with quoted string, booleans, numbers & pipe arrays
    const csvText = [
      'externalSku,name,brand,category,priceVnd,stockQuantity,imageUrl,specVerified,supportedFormFactors,driveBays35,maxFans120mm',
      'CASE-CSV-1,"Case Pro, Mesh Black",Lian Li,CASE,2590000,6,/assets/parts/case.svg,true,ATX|mATX|ITX,2,8',
      'HDD-CSV-1,WD Red 4TB,Western Digital,HDD,2890000,12,/assets/parts/ssd.svg,true,,0,0',
    ].join('\n');

    const parsedRows = parseCatalogCsv(csvText);
    expect(parsedRows[0]?.name).toBe('Case Pro, Mesh Black');
    expect(parsedRows[0]?.supportedFormFactors).toEqual(['ATX', 'mATX', 'ITX']);

    const csvRes = await adapter.importBatch({
      sourceName: 'Admin CSV',
      csvText: [
        'externalSku,name,brand,category,priceVnd,stockQuantity,imageUrl,specVerified,supportedFormFactors,driveBays35,maxFans120mm',
        'CASE-CSV-1,"Case Pro, Mesh Black",Lian Li,CASE,2590000,6,/assets/parts/case.svg,true,ATX|mATX|ITX,2,8',
      ].join('\n'),
    });
    expect(csvRes.created).toBe(1);
    const csvCase = [...rows.values()].find((r) => r.externalSku === 'CASE-CSV-1')!;
    expect(csvCase.name).toBe('Case Pro, Mesh Black');
    expect(csvCase.slotGroup).toBe('CORE');
    expect(csvCase.supportedFormFactors).toEqual(['ATX', 'mATX', 'ITX']);
    expect(csvCase.driveBays35).toBe(2);
    expect(csvCase.maxFans120mm).toBe(8);

    // Boundary check: 0 items & 201 items rejected
    await expect(adapter.importBatch({ sourceName: 'Empty', items: [] })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_PAYLOAD',
    });
    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      externalSku: `SKU-${i}`,
      name: `Part ${i}`,
      brand: 'Brand',
      category: 'SSD',
      priceVnd: 1_000_000,
    }));
    await expect(adapter.importBatch({ sourceName: 'Too Many', items: tooMany })).rejects.toMatchObject({
      code: 'INVALID_IMPORT_PAYLOAD',
    });
  });

  it('extracts specs category-aware without RAM->VRAM bug, forces specVerified=false, and falls back on LLM timeout/error', async () => {
    const ram = deterministicExtractSpec('Corsair Vengeance 32GB (2x16GB) DDR5 5600MHz CL36 Non-ECC', 'RAM');
    expect(ram.ramType).toBe('DDR5');
    expect(ram.ramSticks).toBe(2);
    expect(ram.ramCapacityGb).toBe(32);
    expect(ram.ramSpeedMhz).toBe(5600);
    expect(ram.casLatency).toBe(36);
    expect(ram.isEcc).toBe(false);
    expect(ram.vramGb).toBeNull();

    const ramEcc = deterministicExtractSpec('Kingston Server Premier 32GB DDR5-6000 CL30 ECC', 'RAM');
    expect(ramEcc.ramType).toBe('DDR5');
    expect(ramEcc.ramCapacityGb).toBe(32);
    expect(ramEcc.ramSpeedMhz).toBe(6000);
    expect(ramEcc.casLatency).toBe(30);
    expect(ramEcc.isEcc).toBe(true);
    expect(ramEcc.vramGb).toBeNull();

    const gpu = deterministicExtractSpec('RTX 4060 Ti 16GB GDDR6, length 281mm, 12VHPWR', 'GPU');
    expect(gpu.vramGb).toBe(16);
    expect(gpu.gpuLengthMm).toBe(281);
    expect(gpu.has12vhpwr).toBe(true);

    const monitor = deterministicExtractSpec('ASUS 27" 2K Fast IPS 180Hz 99% sRGB', 'MONITOR');
    expect(monitor.screenSizeInch).toBe(27);
    expect(monitor.resolution).toBe('2K');
    expect(monitor.panelType).toBe('IPS');
    expect(monitor.refreshRateHz).toBe(180);
    expect(monitor.srgbCoverage).toBe(99);

    // LLM success path still forces specVerified = false
    const llmOk = new SpecExtractorService(async () =>
      JSON.stringify({ socket: 'AM5', tdpWatts: 65, hasIntegratedGpu: true, specVerified: true }),
    );
    const okRes = await llmOk.extract('AMD Ryzen 5 7600 AM5 65W iGPU', 'CPU');
    expect(okRes.usedLlm).toBe(true);
    expect(okRes.extracted.socket).toBe('AM5');
    expect(okRes.extracted.hasIntegratedGpu).toBe(true);
    expect(okRes.extracted.specVerified).toBe(false);

    // LLM timeout -> falls back deterministically
    const llmSlow = new SpecExtractorService(
      () => new Promise<string>(() => {}),
      20,
    );
    const timeoutRes = await llmSlow.extract('Intel Core i5-12400F LGA1700 65W', 'CPU');
    expect(timeoutRes.usedLlm).toBe(false);
    expect(timeoutRes.extracted.socket).toBe('LGA1700');
    expect(timeoutRes.extracted.hasIntegratedGpu).toBe(false);
  });

  it('guarantees ACID atomic stock reserve (no overselling, 409 OUT_OF_STOCK) and concurrent idempotent release', async () => {
    const { prisma, rows, reservations } = createInMemoryCatalogPrisma([
      makeFakeComponentRow({
        id: 'gpu-last',
        externalSku: 'GPU-LAST-1',
        name: 'Last RTX 4070',
        category: 'GPU',
        stockQuantity: 1,
      }),
      makeFakeComponentRow({
        id: 'cpu-a',
        externalSku: 'CPU-A',
        name: 'CPU A',
        category: 'CPU',
        stockQuantity: 5,
      }),
    ]);
    const repo = new PrismaCatalogRepository(prisma);

    // Verify deterministic componentId ordering (prevents deadlocks)
    const callOrder: string[] = [];
    const spyingTx = {
      component: {
        updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
          callOrder.push(where.id);
          return { count: 1 };
        }),
      },
      stockReservation: {
        create: vi.fn(async () => ({})),
      },
    };
    await repo.reserveStockAtomic(spyingTx, 'ord-sort', [
      { componentId: 'z-part', quantity: 1 },
      { componentId: 'a-part', quantity: 2 },
    ]);
    expect(callOrder).toEqual(['a-part', 'z-part']);

    // Concurrent race on last stock item (stock = 1)
    const results = await Promise.allSettled([
      repo.reserveStockAtomic(prisma, 'ord-1', [{ componentId: 'gpu-last', quantity: 1, componentName: 'Last RTX 4070' }]),
      repo.reserveStockAtomic(prisma, 'ord-2', [{ componentId: 'gpu-last', quantity: 1, componentName: 'Last RTX 4070' }]),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, code: 'OUT_OF_STOCK' });
    expect(rows.get('gpu-last')?.stockQuantity).toBe(0);

    // Concurrent double releaseStock is idempotent: increments stock exactly ONCE
    const reservedOrderId = [...reservations.values()][0]!.orderId;
    await Promise.all([
      repo.releaseStock(prisma, reservedOrderId),
      repo.releaseStock(prisma, reservedOrderId),
    ]);
    expect(rows.get('gpu-last')?.stockQuantity).toBe(1);
    expect([...reservations.values()][0]!.status).toBe('RELEASED');

    // Sequential third call still does nothing
    await repo.releaseStock(prisma, reservedOrderId);
    expect(rows.get('gpu-last')?.stockQuantity).toBe(1);
  });

  it('auto-resolves CPU/GPU benchmarkScore & isEstimated via BenchmarkResolverService (table, variant, price-tier, null)', async () => {
    const resolver = new BenchmarkResolverService();

    // Layer 1: Exact canonical match -> isEstimated = false
    const cpuMatch = resolver.resolve({
      name: 'Intel Core i5-14600K (Box Chính Hãng)',
      category: 'CPU',
      priceVnd: 7_490_000,
      hasIntegratedGpu: true,
    });
    expect(cpuMatch.benchmarkScore).toBe(22400);
    expect(cpuMatch.igpuBenchmarkScore).toBe(2400);
    expect(cpuMatch.isEstimated).toBe(false);

    const gpuMatch = resolver.resolve({
      name: 'MSI GeForce RTX 4060 VENTUS 2X BLACK 8GB OC',
      category: 'GPU',
      priceVnd: 7_890_000,
    });
    expect(gpuMatch.benchmarkScore).toBe(10800);
    expect(gpuMatch.isEstimated).toBe(false);

    // Layer 2a: Base model + uncataloged variant suffix -> isEstimated = true
    const variantGpu = resolver.resolve({
      name: 'ASUS Dual GeForce RTX 5060 Ti OC 16GB',
      category: 'GPU',
      priceVnd: 12_500_000,
    });
    expect(variantGpu.isEstimated).toBe(true);
    expect(variantGpu.benchmarkScore).toBeGreaterThan(12800);
    expect(variantGpu.referenceComponentId).toBe('GPU-NV-5060');
    expect(variantGpu.estimationMethod).toContain('TI');

    // Layer 2b: Completely unknown model -> price-tier interpolation from verified peers
    const peers = [
      {
        externalSku: 'GPU-NV-3060-12G',
        name: 'RTX 3060',
        category: 'GPU' as const,
        priceVnd: 6_690_000,
        benchmarkScore: 8800,
        isEstimated: false,
      },
      {
        externalSku: 'GPU-NV-4070S-12G',
        name: 'RTX 4070 SUPER',
        category: 'GPU' as const,
        priceVnd: 16_490_000,
        benchmarkScore: 17900,
        isEstimated: false,
      },
    ];
    const futureGpu = resolver.resolve(
      { name: 'NextGen HyperCard Z9000', category: 'GPU', priceVnd: 11_590_000 },
      peers,
    );
    expect(futureGpu.isEstimated).toBe(true);
    expect(futureGpu.benchmarkScore).toBeGreaterThan(12000);
    expect(futureGpu.benchmarkScore).toBeLessThan(15000);
    expect(futureGpu.estimationMethod).toBeTruthy();
    expect(futureGpu.referenceComponentId).toBeTruthy();

    // Non-CPU/GPU always returns null & isEstimated = false
    const nonCompute = resolver.resolve({ name: 'LG UltraGear 27"', category: 'MONITOR', priceVnd: 5_000_000 }, peers);
    expect(nonCompute.benchmarkScore).toBeNull();
    expect(nonCompute.isEstimated).toBe(false);

    // End-to-end POST /api/catalog/components without benchmarkScore auto-fills score in DB
    const { prisma, rows } = createInMemoryCatalogPrisma([
      makeFakeComponentRow({
        id: 'peer-gpu-1',
        externalSku: 'GPU-NV-3060-12G',
        name: 'NVIDIA GeForce RTX 3060 12GB',
        category: 'GPU',
        priceVnd: 6_690_000,
        benchmarkScore: 8800,
        isEstimated: false,
      }),
    ]);
    const app = createApp({ prisma });
    const adminToken = await makeJwt('admin-1', 'ADMIN');

    const resExact = await request(app)
      .post('/api/catalog/components')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        externalSku: 'GPU-AUTO-4070',
        name: 'Gigabyte GeForce RTX 4070 Windforce OC',
        brand: 'Gigabyte',
        category: 'GPU',
        priceVnd: 14_990_000,
        stockQuantity: 5,
      });
    expect(resExact.status).toBe(201);
    const savedExact = [...rows.values()].find((r) => r.externalSku === 'GPU-AUTO-4070')!;
    expect(savedExact.benchmarkScore).toBe(15400);
    expect(savedExact.isEstimated).toBe(false);

    const resUnknown = await request(app)
      .post('/api/catalog/components')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        externalSku: 'GPU-AUTO-FUTURE',
        name: 'FutureCard X999',
        brand: 'Generic',
        category: 'GPU',
        priceVnd: 8_000_000,
        stockQuantity: 4,
      });
    expect(resUnknown.status).toBe(201);
    const savedUnknown = [...rows.values()].find((r) => r.externalSku === 'GPU-AUTO-FUTURE')!;
    expect(savedUnknown.isEstimated).toBe(true);
    expect(savedUnknown.benchmarkScore).toBeGreaterThan(8800);
    expect(savedUnknown.referenceComponentId).toBe('GPU-NV-3060-12G');
  });

  it('persists RAM fields (ramSpeedMhz/casLatency/isEcc), handles Layer 2 k-NN & Layer 3 Admin benchmarkProfile override, and records audit logs', async () => {
    const resolver = new BenchmarkResolverService();

    // Layer 3 override for CPU (MEASURED) and GPU (ESTIMATED)
    const cpuOverride = resolver.resolve({
      name: 'Custom CPU X1',
      category: 'CPU',
      priceVnd: 5_000_000,
      overrideProfile: {
        singleCoreIndex: 60,
        multiCoreIndex: 80,
        confidence: 'MEASURED',
        sourceSummary: 'Lab Verified',
      },
    });
    expect(cpuOverride.isEstimated).toBe(false);
    expect(cpuOverride.benchmarkScore).toBeGreaterThan(15000);
    expect(cpuOverride.benchmarkProfile?.singleCoreIndex).toBe(60);
    expect(cpuOverride.benchmarkProfile?.multiCoreIndex).toBe(80);

    const gpuOverride = resolver.resolve({
      name: 'Custom GPU Z1',
      category: 'GPU',
      priceVnd: 9_000_000,
      overrideProfile: {
        gaming1080pIndex: 70,
        gaming1440pIndex: 68,
        creatorComputeIndex: 65,
        hasCuda: true,
        hasHardwareAv1: true,
        confidence: 'ESTIMATED',
        sourceSummary: 'Admin Est',
      },
    });
    expect(gpuOverride.isEstimated).toBe(true);
    expect(gpuOverride.benchmarkProfile?.hasCuda).toBe(true);
    expect(gpuOverride.benchmarkProfile?.hasHardwareAv1).toBe(true);

    // Layer 2 k-NN returns multi-dimensional benchmarkProfile for unknown CPU/GPU
    const knnGpu = resolver.resolve(
      { name: 'Mystery NVIDIA RTX 9900', brand: 'NVIDIA', category: 'GPU', priceVnd: 12_000_000, vramGb: 12 },
      [
        {
          externalSku: 'GPU-NV-3060-12G',
          name: 'RTX 3060',
          brand: 'NVIDIA',
          category: 'GPU',
          priceVnd: 6_690_000,
          vramGb: 12,
          benchmarkScore: 8800,
          isEstimated: false,
          benchmarkProfile: {
            gaming1080pIndex: 50,
            gaming1440pIndex: 50,
            creatorComputeIndex: 50,
            hasCuda: true,
            hasHardwareAv1: false,
            confidence: 'MEASURED',
            sourceSummary: 'Ref',
          },
        },
        {
          externalSku: 'GPU-NV-4070S-12G',
          name: 'RTX 4070 SUPER',
          brand: 'NVIDIA',
          category: 'GPU',
          priceVnd: 16_490_000,
          vramGb: 12,
          benchmarkScore: 17900,
          isEstimated: false,
          benchmarkProfile: {
            gaming1080pIndex: 100,
            gaming1440pIndex: 104,
            creatorComputeIndex: 98,
            hasCuda: true,
            hasHardwareAv1: true,
            confidence: 'MEASURED',
            sourceSummary: 'Ref',
          },
        },
      ],
    );
    expect(knnGpu.isEstimated).toBe(true);
    expect(knnGpu.benchmarkProfile?.gaming1080pIndex).toBeGreaterThan(50);
    expect(knnGpu.benchmarkProfile?.gaming1440pIndex).toBeGreaterThan(50);
    expect(knnGpu.benchmarkProfile?.creatorComputeIndex).toBeGreaterThan(50);
    expect(knnGpu.benchmarkProfile?.hasCuda).toBe(true);

    // HTTP import + PATCH for RAM fields & benchmarkProfile override + audit log persistence
    const { prisma, rows, auditLogs } = createInMemoryCatalogPrisma([]);
    const app = createApp({ prisma });
    const adminToken = await makeJwt('admin-1', 'ADMIN');

    const importRes = await request(app)
      .post('/api/catalog/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sourceName: 'RAM+GPU Test',
        items: [
          {
            externalSku: 'RAM-D5-6000-CL30',
            name: 'G.Skill Trident Z5 32GB (2x16GB) DDR5-6000 CL30',
            brand: 'G.Skill',
            category: 'RAM',
            priceVnd: 3_290_000,
            stockQuantity: 10,
            ramType: 'DDR5',
            ramSticks: 2,
            ramCapacityGb: 32,
            ramSpeedMhz: 6000,
            casLatency: 30,
            isEcc: false,
            specVerified: true,
          },
          {
            externalSku: 'GPU-OV-1',
            name: 'Prototype GPU',
            brand: 'NVIDIA',
            category: 'GPU',
            priceVnd: 11_000_000,
            stockQuantity: 5,
            benchmarkProfile: {
              gaming1080pIndex: 80,
              gaming1440pIndex: 76,
              creatorComputeIndex: 70,
              hasCuda: true,
              hasHardwareAv1: true,
              confidence: 'MEASURED',
              sourceSummary: 'Lab Run 1',
            },
          },
        ],
      });
    expect(importRes.status).toBe(200);
    const importedRam = [...rows.values()].find((r) => r.externalSku === 'RAM-D5-6000-CL30')!;
    expect(importedRam.ramSpeedMhz).toBe(6000);
    expect(importedRam.casLatency).toBe(30);
    expect(importedRam.isEcc).toBe(false);

    const importedGpu = [...rows.values()].find((r) => r.externalSku === 'GPU-OV-1')!;
    expect(importedGpu.isEstimated).toBe(false);
    expect(importedGpu.benchmarkScore).toBeGreaterThan(12000);

    const patchRamRes = await request(app)
      .patch(`/api/catalog/components/${importedRam.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ramSpeedMhz: 6400, casLatency: 32, isEcc: true });
    expect(patchRamRes.status).toBe(200);
    expect(patchRamRes.body.data.ramSpeedMhz).toBe(6400);
    expect(patchRamRes.body.data.casLatency).toBe(32);
    expect(patchRamRes.body.data.isEcc).toBe(true);

    const patchGpuRes = await request(app)
      .patch(`/api/catalog/components/${importedGpu.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        benchmarkProfile: {
          gaming1080pIndex: 90,
          gaming1440pIndex: 88,
          creatorComputeIndex: 85,
          hasCuda: true,
          hasHardwareAv1: true,
          confidence: 'ESTIMATED',
          sourceSummary: 'Lab Est 2',
        },
      });
    expect(patchGpuRes.status).toBe(200);
    expect(patchGpuRes.body.data.isEstimated).toBe(true);
    expect(patchGpuRes.body.data.benchmarkScore).toBeGreaterThan(importedGpu.benchmarkScore!);

    // Wait briefly for fire-and-forget audit.record promises
    await new Promise((r) => setTimeout(r, 10));
    expect(auditLogs.some((l) => l.action === 'CATALOG_BULK_IMPORT')).toBe(true);
    expect(auditLogs.filter((l) => l.action === 'CATALOG_UPDATE').length).toBeGreaterThanOrEqual(2);
  });
});
