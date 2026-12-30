import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { ALL_SEED_COMPONENTS } from '../prisma/catalog-data.js';
import type { ComponentRecord, WorkloadRecord } from '../src/modules/catalog/contracts/index.js';
import { PrismaCatalogRepository } from '../src/modules/catalog/infrastructure/prisma-catalog.repository.js';
import { getWorkloadProfile, ScoringEngine } from '../src/modules/scoring/index.js';
import {
  createDefaultRequirementState,
  getNextInterviewQuestion,
} from '../src/modules/aiAssistant/domain/requirement-state.js';
import { SepayAdapter } from '../src/modules/commerce/infrastructure/sepay.adapter.js';
import { ConflictAppError } from '../src/shared/errors/app-error.js';

function hydrateSeedComponents(): ComponentRecord[] {
  return ALL_SEED_COMPONENTS.map((seed) => ({
    id: seed.externalSku,
    externalSku: seed.externalSku,
    name: seed.name,
    brand: seed.brand,
    category: seed.category,
    slotGroup: seed.slotGroup ?? 'CORE',
    priceVnd: seed.priceVnd,
    stockQuantity: seed.stockQuantity,
    imageUrl: seed.imageUrl,
    colorTheme: seed.colorTheme,
    isActive: true,
    specVerified: seed.specVerified,
    specSource: seed.specSource,
    priceSyncedAt: null,
    socket: seed.socket ?? null,
    tdpWatts: seed.tdpWatts ?? null,
    ramType: seed.ramType ?? null,
    ramSlots: seed.ramSlots ?? null,
    ramSticks: seed.ramSticks ?? null,
    ramCapacityGb: seed.ramCapacityGb ?? null,
    formFactor: seed.formFactor ?? null,
    supportedFormFactors: seed.supportedFormFactors ?? [],
    psuWattage: seed.psuWattage ?? null,
    psuEfficiency: seed.psuEfficiency ?? null,
    pcie8PinCount: seed.pcie8PinCount ?? null,
    has12vhpwr: seed.has12vhpwr ?? null,
    eps8PinCount: seed.eps8PinCount ?? null,
    gpuLengthMm: seed.gpuLengthMm ?? null,
    maxGpuLengthMm: seed.maxGpuLengthMm ?? null,
    vramGb: seed.vramGb ?? null,
    coolerType: seed.coolerType ?? null,
    coolerHeightMm: seed.coolerHeightMm ?? null,
    maxCoolerHeightMm: seed.maxCoolerHeightMm ?? null,
    radiatorSizeMm: seed.radiatorSizeMm ?? null,
    supportedRadiatorSizesMm: seed.supportedRadiatorSizesMm ?? [],
    supportedSockets: seed.supportedSockets ?? [],
    ssdCapacityGb: seed.ssdCapacityGb ?? null,
    ssdInterface: seed.ssdInterface ?? null,
    hasIntegratedGpu: seed.hasIntegratedGpu ?? null,
    igpuBenchmarkScore: seed.igpuBenchmarkScore ?? null,
    driveBays35: seed.driveBays35 ?? null,
    maxFans120mm: seed.maxFans120mm ?? null,
    availablePcieSlots: seed.availablePcieSlots ?? null,
    hasIntegratedWifi: seed.hasIntegratedWifi ?? null,
    hddCapacityGb: seed.hddCapacityGb ?? null,
    fanSizeMm: seed.fanSizeMm ?? null,
    expansionType: seed.expansionType ?? null,
    screenSizeInch: seed.screenSizeInch ?? null,
    resolution: seed.resolution ?? null,
    refreshRateHz: seed.refreshRateHz ?? null,
    panelType: seed.panelType ?? null,
    srgbCoverage: seed.srgbCoverage ?? null,
    benchmarkScore: seed.benchmarkScore ?? null,
    benchmarkSource: seed.benchmarkSource ?? null,
    benchmarkVersion: seed.benchmarkVersion ?? null,
    isEstimated: seed.isEstimated ?? false,
    estimationMethod: seed.estimationMethod ?? null,
    referenceComponentId: null,
  }));
}

function createFakeWorkloadPrisma(initial: WorkloadRecord[]) {
  const rows = new Map(initial.map((w) => [w.id, { ...w, createdAt: new Date(), updatedAt: new Date() }]));
  return {
    workload: {
      findMany: async () => [...rows.values()].sort((a, b) => a.id.localeCompare(b.id)),
      findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      count: async () => rows.size,
      create: async ({ data }: { data: WorkloadRecord }) => {
        if (rows.has(data.id)) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const rec = { ...data, createdAt: new Date(), updatedAt: new Date() };
        rows.set(data.id, rec);
        return rec;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<WorkloadRecord> }) => {
        const cur = rows.get(where.id);
        if (!cur) throw new Error('Not found');
        const next = { ...cur, ...data, updatedAt: new Date() };
        rows.set(where.id, next);
        return next;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const cur = rows.get(where.id);
        if (!cur) throw new Error('Not found');
        rows.delete(where.id);
        return cur;
      },
    },
  } as unknown as PrismaClient;
}

describe('Chặng 2A — Dynamic Workload CRUD, Scoring & SePay Public Bank Info', () => {
  const streamWorkload: WorkloadRecord = {
    id: 'stream_content',
    name: 'Livestream & Quay dựng',
    description: 'Cân bằng CPU đa nhân và GPU encode AV1 cho streamer.',
    alphaCpu: 0.45,
    betaPerf: 0.5,
    betaFit: 0.3,
    betaValue: 0.2,
    minRamGb: 32,
    minVramGb: 12,
    minSsdGb: 1000,
  };

  it('derives a valid dynamic WorkloadProfileConfig and scores a custom Admin workload', () => {
    const profile = getWorkloadProfile(streamWorkload);
    expect(profile.id).toBe('stream_content');
    expect(profile.recommendedVramGb).toBe(12);
    expect(profile.preferCuda).toBe(true);
    const weightSum =
      profile.wSingleCore +
      profile.wMultiCore +
      profile.wGaming1080 +
      profile.wGaming1440 +
      profile.wCompute;
    expect(weightSum).toBeCloseTo(1.0, 2);

    const parts = hydrateSeedComponents();
    const bySku = (sku: string) => parts.find((p) => p.externalSku === sku)!;
    const engine = new ScoringEngine();
    const scores = engine.score({
      cpu: bySku('CPU-INT-13400F'),
      mainboard: bySku('MB-MSI-B760M-D4'),
      ram: bySku('RAM-CRS-32G-D4'),
      gpu: bySku('GPU-NV-4070S-12G'),
      psu: bySku('PSU-CRS-750-GL'),
      casePart: bySku('CASE-NZXT-H5-FLOW'),
      cooler: bySku('CLR-TR-PA120'),
      ssd: bySku('SSD-WD-SN770-1T'),
      workload: streamWorkload,
      targetBudgetVnd: 32_000_000,
    });

    expect(scores.sPerf).toBeGreaterThan(0);
    expect(scores.sPerf).toBeLessThanOrEqual(100);
    expect(scores.sOverall).toBeGreaterThan(0);
    expect(Number.isFinite(scores.sOverall)).toBe(true);
    expect(scores.budgetAllocation).toBeDefined();
  });

  it('generates Adaptive Interview workload options dynamically from DB records', () => {
    const state = createDefaultRequirementState();
    const officeWl: WorkloadRecord = {
      id: 'ke_toan_van_phong',
      name: 'Kế toán & Văn phòng',
      description: 'Êm ái, tiết kiệm điện, dùng đồ họa tích hợp.',
      alphaCpu: 0.85,
      betaPerf: 0.35,
      betaFit: 0.3,
      betaValue: 0.35,
      minRamGb: 16,
      minVramGb: 0,
      minSsdGb: 512,
    };

    const question = getNextInterviewQuestion(state, [streamWorkload, officeWl]);
    expect(question).not.toBeNull();
    expect(question!.id).toBe('workload');
    expect(question!.options.map((o) => o.id)).toEqual(['stream_content', 'ke_toan_van_phong']);
    expect(question!.options[0]!.label).toBe('Livestream & Quay dựng');
    expect(question!.options[0]!.answer.useIgpu).toBe(false);
    expect(question!.options[1]!.answer.useIgpu).toBe(true);
  });

  it('supports create, update, duplicate guard, delete, and last-workload guard in PrismaCatalogRepository', async () => {
    const fakePrisma = createFakeWorkloadPrisma([streamWorkload]);
    const repo = new PrismaCatalogRepository(fakePrisma);

    // Duplicate ID must throw ConflictAppError
    await expect(repo.createWorkload(streamWorkload)).rejects.toThrow(ConflictAppError);

    // Deleting the sole remaining workload must be blocked
    await expect(repo.deleteWorkload('stream_content')).rejects.toMatchObject({
      code: 'LAST_WORKLOAD_REQUIRED',
    });

    // Create a second workload
    const second: WorkloadRecord = {
      id: 'cad_2d',
      name: 'AutoCAD 2D',
      description: 'Ưu tiên xung đơn nhân CPU.',
      alphaCpu: 0.7,
      betaPerf: 0.45,
      betaFit: 0.3,
      betaValue: 0.25,
      minRamGb: 16,
      minVramGb: 4,
      minSsdGb: 512,
    };
    const created = await repo.createWorkload(second);
    expect(created.id).toBe('cad_2d');

    // Update
    const updated = await repo.updateWorkload('cad_2d', { name: 'AutoCAD 2D / Revit nhẹ' });
    expect(updated.name).toBe('AutoCAD 2D / Revit nhẹ');

    // Delete succeeds when > 1 workload remains
    const deleted = await repo.deleteWorkload('cad_2d');
    expect(deleted).toEqual({ deleted: true, id: 'cad_2d' });
    expect(await repo.listWorkloads()).toHaveLength(1);
  });

  it('returns public SePay bank info without ever leaking SEPAY_API_KEY', () => {
    const sepay = new SepayAdapter();
    const info = sepay.getPublicBankInfo();

    expect(info).toHaveProperty('bankCode');
    expect(info).toHaveProperty('accountNumber');
    expect(info).toHaveProperty('accountName');
    expect(typeof info.configured).toBe('boolean');
    expect(Object.keys(info).sort()).toEqual([
      'accountName',
      'accountNumber',
      'bankCode',
      'configured',
    ]);
  });
});
