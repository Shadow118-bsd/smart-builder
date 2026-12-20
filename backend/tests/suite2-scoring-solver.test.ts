import { describe, expect, it } from 'vitest';
import { ALL_SEED_COMPONENTS, SEED_WORKLOADS } from '../prisma/catalog-data.js';
import type { ComponentRecord } from '../src/modules/catalog/contracts/index.js';
import { CompatibilityEngine } from '../src/modules/compatibility/index.js';
import { ScoringEngine } from '../src/modules/scoring/index.js';
import { OptimizationSolver, type BudgetTradeoffOption } from '../src/modules/optimization/index.js';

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
    referenceComponentId: seed.referenceComponentId ?? null,
  }));
}

describe('Suite 2: ScoringEngine & OptimizationSolver (Full, Partial, iGPU, Two-Phase & Trade-offs)', () => {
  const scoring = new ScoringEngine();
  const solver = new OptimizationSolver();
  const compat = new CompatibilityEngine();
  const components = hydrateSeedComponents();
  const byId = new Map(components.map((c) => [c.id, c]));
  const wl1080 = SEED_WORKLOADS.find((w) => w.id === 'gaming_1080p')!;
  const wl2k = SEED_WORKLOADS.find((w) => w.id === 'gaming_2k_aaa')!;
  const wlVideo = SEED_WORKLOADS.find((w) => w.id === 'video_editing_4k')!;
  const wlIgpu = SEED_WORKLOADS.find((w) => w.id === 'office_igpu')!;

  it('scores the exact Baseline (i5-12400F + RTX 3060) at S_Perf = 50 with deterministic WorkloadMetrics', () => {
    const scores = scoring.score({
      cpu: byId.get('CPU-INT-12400F')!,
      mainboard: byId.get('MB-MSI-B760M-D4')!,
      ram: byId.get('RAM-KST-16G-D4')!,
      gpu: byId.get('GPU-NV-3060-12G')!,
      psu: byId.get('PSU-CM-650-V2')!,
      casePart: byId.get('CASE-MNT-AIR100')!,
      cooler: byId.get('CLR-TR-PA120')!,
      ssd: byId.get('SSD-WD-SN770-1T')!,
      workload: wl1080,
    });
    expect(scores.sPerf).toBe(50);
    expect(scores.sOverall).toBeGreaterThan(0);
    expect(scores.sOverall).toBeLessThanOrEqual(100);
    expect(scores.benchmarkStatus).toBe('FULL');
    expect(scores.metrics).toBeDefined();
    expect(scores.metrics!.fps1080p).toBeGreaterThan(80);
    expect(scores.metrics!.noiseDb).toBeGreaterThanOrEqual(26);
  });

  it('excludes Tier 3 peripherals from PC S_Value denominator (BR-003)', () => {
    const baseInput = {
      cpu: byId.get('CPU-INT-12400F')!,
      mainboard: byId.get('MB-MSI-B760M-D4')!,
      ram: byId.get('RAM-KST-16G-D4')!,
      gpu: byId.get('GPU-NV-3060-12G')!,
      psu: byId.get('PSU-CM-650-V2')!,
      casePart: byId.get('CASE-MNT-AIR100')!,
      cooler: byId.get('CLR-TR-PA120')!,
      ssd: byId.get('SSD-WD-SN770-1T')!,
      workload: wl1080,
    };
    const pcOnly = scoring.score(baseInput);
    const withMonitor = scoring.score({
      ...baseInput,
      peripherals: [byId.get('MON-DELL-27QHD-SRGB')!],
    });
    expect(withMonitor.sValue).toBe(pcOnly.sValue);
    expect(withMonitor.pcTotalPriceVnd).toBe(pcOnly.pcTotalPriceVnd);
    expect(withMonitor.peripheralsTotalPriceVnd).toBe(7_490_000);
  });

  it('computes Partial Live Benchmark cleanly when Workbench only has CPU + RAM selected', () => {
    const partial = scoring.evaluatePartial({
      cpu: byId.get('CPU-INT-12400F')!,
      ram: byId.get('RAM-KST-16G-D4')!,
      workload: wl1080,
    });
    expect(partial.benchmarkStatus).toBe('PARTIAL_LIVE');
    expect(Number.isNaN(partial.sPerf)).toBe(false);
    expect(partial.sPerf).toBeGreaterThan(0);
    expect(partial.metrics?.fps1080p).toBeGreaterThan(0);
    expect(partial.metrics?.estimatedWatts).toBeGreaterThan(100);
  });

  it('supports all 5 objective policies (Balanced, Performance, Value, Min Noise, Max Upgradeability)', () => {
    const policies = [
      'BEST_BALANCED',
      'BEST_PERFORMANCE',
      'BEST_VALUE',
      'MIN_NOISE',
      'MAX_UPGRADEABILITY',
    ] as const;

    for (const objectivePolicy of policies) {
      const builds = solver.solve({
        components,
        workload: wl2k,
        budgetVnd: 32_000_000,
        objectivePolicy,
        topK: 1,
      });
      expect(builds.length).toBe(1);
      expect(builds[0]!.totalPriceVnd).toBeLessThanOrEqual(32_000_000);
      expect(builds[0]!.compatibility.isCompatible).toBe(true);
    }
  });

  it('solves office_igpu builds without discrete GPU (7 core slots + iGPU)', () => {
    const builds = solver.solve({
      components,
      workload: wlIgpu,
      budgetVnd: 16_000_000,
      objectivePolicy: 'BEST_VALUE',
      useIgpu: true,
      topK: 2,
    });
    expect(builds.length).toBeGreaterThan(0);
    for (const b of builds) {
      expect(b.useIgpu).toBe(true);
      expect(b.slots.gpu).toBeNull();
      expect(b.slots.cpu.hasIntegratedGpu).toBe(true);
      expect(b.totalPriceVnd).toBeLessThanOrEqual(16_000_000);
      expect(b.compatibility.isCompatible).toBe(true);
      expect(b.compatibility.verificationStatus).toBe('VERIFIED');
    }
  });

  it('runs Two-Phase Budget Split when Monitor is requested alongside PC Core', () => {
    const builds = solver.solve({
      components,
      workload: wlVideo,
      budgetVnd: 32_000_000,
      objectivePolicy: 'BEST_BALANCED',
      includePeripherals: ['MONITOR'],
      topK: 2,
    });
    expect(builds.length).toBeGreaterThan(0);
    const best = builds[0]!;
    expect(best.peripherals.some((p) => p.category === 'MONITOR')).toBe(true);
    expect(best.budgetSplit).toBeDefined();
    expect(best.budgetSplit!.peripheralsBudgetVnd).toBeGreaterThan(0);
    expect(best.pcTotalPriceVnd + best.peripheralsTotalPriceVnd).toBe(best.totalPriceVnd);
    expect(best.totalPriceVnd).toBeLessThanOrEqual(32_000_000);
  });

  it('validates R8 (HDD bays), R9 (Case fans), R10 (PCIe + Redundant Wi-Fi) & Monitor mismatch warning', () => {
    const base = {
      cpu: byId.get('CPU-INT-12400')!,
      mainboard: byId.get('MB-MSI-B760M-D4')!,
      ram: byId.get('RAM-KST-16G-D4')!,
      gpu: null,
      psu: byId.get('PSU-CM-650-V2')!,
      casePart: byId.get('CASE-DC-CH370')!,
      cooler: byId.get('CLR-TR-PA120')!,
      ssd: byId.get('SSD-WD-SN770-1T')!,
      useIgpu: true,
    };

    const failR8R9R10 = compat.evaluate({
      ...base,
      addons: [
        { component: byId.get('HDD-WD-BLUE-2TB')!, quantity: 3 }, // Case has 2 bays -> R8 fail
        { component: byId.get('FAN-ARCTIC-P12')!, quantity: 8 }, // Case max 6 fans -> R9 fail
        { component: byId.get('WIFI-TP-AX3000')!, quantity: 3 }, // Board has 2 PCIe -> R10 fail + redundant Wi-Fi
      ],
      peripherals: [byId.get('MON-ASUS-27QHD-180')!], // 2K 180Hz on iGPU -> soft warning
    });

    expect(failR8R9R10.isCompatible).toBe(false);
    expect(failR8R9R10.issues.some((i) => i.ruleId === 'R8')).toBe(true);
    expect(failR8R9R10.issues.some((i) => i.ruleId === 'R9')).toBe(true);
    expect(failR8R9R10.issues.some((i) => i.ruleId === 'R10')).toBe(true);
    expect(failR8R9R10.warnings.some((w) => w.code === 'WARN_REDUNDANT_WIFI')).toBe(true);
    expect(failR8R9R10.warnings.some((w) => w.code === 'WARN_MONITOR_RES_GPU_MISMATCH')).toBe(true);
  });

  it('returns Top 3 diverse VERIFIED builds within budget on the catalog', () => {
    const builds = solver.solve({
      components,
      workload: wl2k,
      budgetVnd: 28_000_000,
      objectivePolicy: 'BEST_BALANCED',
      topK: 3,
    });
    expect(builds.length).toBe(3);
    for (const b of builds) {
      expect(b.totalPriceVnd).toBeLessThanOrEqual(28_000_000);
      expect(b.compatibility.verificationStatus).toBe('VERIFIED');
      expect(b.compatibility.isCompatible).toBe(true);
    }
  });

  it('skips single unbenchmarked GPU (Candidate Skipping) instead of crashing', () => {
    const modified = components.map((c) =>
      c.id === 'GPU-AMD-6600-8G' ? { ...c, benchmarkScore: null, isEstimated: false } : c,
    );
    const builds = solver.solve({
      components: modified,
      workload: wl1080,
      budgetVnd: 22_000_000,
      objectivePolicy: 'BEST_BALANCED',
    });
    expect(builds.length).toBeGreaterThan(0);
    expect(builds.every((b) => b.slots.gpu?.id !== 'GPU-AMD-6600-8G')).toBe(true);
  });

  it('throws DATA_INCOMPLETE_ERROR (500) when an entire category has no valid data', () => {
    const noGpus = components.filter((c) => c.category !== 'GPU');
    expect(() =>
      solver.solve({
        components: noGpus,
        workload: wl1080,
        budgetVnd: 25_000_000,
        objectivePolicy: 'BEST_BALANCED',
      }),
    ).toThrowError(/thiếu dữ liệu/i);
  });

  it('throws NO_CATALOG_SOLUTION (422) when no compatible 8-slot combination exists', () => {
    const mismatchPool = components.filter((c) => {
      if (c.category === 'MAINBOARD') return c.id === 'MB-ASROCK-H610M-D4';
      if (c.category === 'RAM') return c.ramType === 'DDR5';
      return true;
    });
    expect(() =>
      solver.solve({
        components: mismatchPool,
        workload: wl1080,
        budgetVnd: 40_000_000,
        objectivePolicy: 'BEST_BALANCED',
      }),
    ).toThrowError(/tổ hợp 8 linh kiện/i);
  });

  it('throws BUDGET_EXCEEDED (422) with exact deficitVnd and up to 3 tradeoffOptions', () => {
    try {
      solver.solve({
        components,
        workload: wl2k,
        budgetVnd: 15_000_000,
        objectivePolicy: 'BEST_BALANCED',
        includePeripherals: ['MONITOR'],
      });
      expect.fail('Expected BUDGET_EXCEEDED');
    } catch (err: unknown) {
      const appErr = err as {
        statusCode: number;
        code: string;
        details: {
          deficitVnd: number;
          minFeasiblePriceVnd: number;
          tradeoffOptions: BudgetTradeoffOption[];
        };
      };
      expect(appErr.statusCode).toBe(422);
      expect(appErr.code).toBe('BUDGET_EXCEEDED');
      expect(appErr.details.minFeasiblePriceVnd).toBeGreaterThan(15_000_000);
      expect(appErr.details.deficitVnd).toBe(appErr.details.minFeasiblePriceVnd - 15_000_000);
      expect(appErr.details.tradeoffOptions).toHaveLength(3);
      expect(appErr.details.tradeoffOptions.map((o) => o.id)).toEqual([
        'SWITCH_IGPU',
        'DETACH_PERIPHERALS',
        'INCREASE_BUDGET',
      ]);
    }
  });

  it('throws NO_CATALOG_SOLUTION (422) instead of 500 when pinned CPU has no iGPU under useIgpu mode', () => {
    const cpuNoIgpu = components.find((c) => c.category === 'CPU' && c.hasIntegratedGpu === false);
    const officeWl = SEED_WORKLOADS.find((w) => w.id === 'office_igpu')!;
    expect(cpuNoIgpu).toBeDefined();
    try {
      solver.solve({
        components,
        workload: officeWl,
        budgetVnd: 20_000_000,
        objectivePolicy: 'BEST_BALANCED',
        useIgpu: true,
        pinnedSlots: { CPU: cpuNoIgpu!.id },
      });
      expect.fail('Expected NO_CATALOG_SOLUTION');
    } catch (err: unknown) {
      const appErr = err as { statusCode: number; code: string };
      expect(appErr.statusCode).toBe(422);
      expect(appErr.code).toBe('NO_CATALOG_SOLUTION');
    }
  });
});
