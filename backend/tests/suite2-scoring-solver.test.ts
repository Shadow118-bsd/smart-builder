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

  it('defaults solve() to returning exactly 1 optimal build with XAI rationale, pros, tradeoffs & budgetAllocation', () => {
    const builds = solver.solve({
      components,
      workload: wl2k,
      budgetVnd: 28_000_000,
      objectivePolicy: 'BEST_BALANCED',
    });
    expect(builds).toHaveLength(1);
    const s = builds[0]!.scores;
    expect(s.sBalance).toBeDefined();
    expect(s.rationale).toBeTruthy();
    expect((s.pros ?? []).length).toBeGreaterThan(0);
    expect((s.tradeoffs ?? []).length).toBeGreaterThan(0);
    expect(s.budgetAllocation).toBeDefined();
    const alloc = s.budgetAllocation!;
    expect(alloc.cpuPct + alloc.gpuPct + alloc.platformPct + alloc.peripheralsPct).toBe(100);
  });

  it('solves new workloads graphic_design_2d (with sRGB monitor) and 3d_render_ai (CUDA + >=12GB VRAM)', () => {
    const wl2d = SEED_WORKLOADS.find((w) => w.id === 'graphic_design_2d')!;
    const wl3d = SEED_WORKLOADS.find((w) => w.id === '3d_render_ai')!;
    expect(wl2d).toBeDefined();
    expect(wl3d).toBeDefined();

    const designBuilds = solver.solve({
      components,
      workload: wl2d,
      budgetVnd: 32_000_000,
      objectivePolicy: 'BEST_BALANCED',
      includePeripherals: ['MONITOR'],
    });
    expect(designBuilds).toHaveLength(1);
    const monitor = designBuilds[0]!.peripherals.find((p) => p.category === 'MONITOR');
    expect(monitor).toBeDefined();
    expect(monitor!.srgbCoverage ?? 0).toBeGreaterThanOrEqual(99);
    expect(designBuilds[0]!.scores.budgetAllocation?.peripheralsPct).toBeGreaterThan(0);

    const aiBuilds = solver.solve({
      components,
      workload: wl3d,
      budgetVnd: 40_000_000,
      objectivePolicy: 'BEST_PERFORMANCE',
    });
    expect(aiBuilds).toHaveLength(1);
    const gpu = aiBuilds[0]!.slots.gpu!;
    expect(gpu.vramGb ?? 0).toBeGreaterThanOrEqual(12);
    expect(gpu.name.toUpperCase()).toMatch(/RTX|NVIDIA/);
  });

  it('handles 500+ synthetic SKUs cleanly in under 250ms via Dominance Pruning & 2-layer Decomposition', () => {
    const expanded: ComponentRecord[] = [...components];
    const perBaseCopies = 10;
    let idx = 0;
    while (expanded.length < 520) {
      const base = components[idx % components.length]!;
      idx += 1;
      expanded.push({
        ...base,
        id: `${base.id}-VAR-${idx}`,
        externalSku: `${base.externalSku}-VAR-${idx}`,
        name: `${base.name} Variant ${idx}`,
        // Mostly slightly pricier/dominated clones simulating real-world retail catalog noise
        priceVnd: base.priceVnd + ((idx % perBaseCopies) + 1) * 150_000,
      });
    }
    expect(expanded.length).toBeGreaterThanOrEqual(500);

    const t0 = performance.now();
    const result = solver.solve({
      components: expanded,
      workload: wl2k,
      budgetVnd: 30_000_000,
      objectivePolicy: 'BEST_BALANCED',
    });
    const elapsedMs = performance.now() - t0;

    expect(result).toHaveLength(1);
    expect(result[0]!.compatibility.isCompatible).toBe(true);
    expect(result[0]!.compatibility.verificationStatus).toBe('VERIFIED');
    expect(result[0]!.totalPriceVnd).toBeLessThanOrEqual(30_000_000);
    expect(elapsedMs).toBeLessThan(250);
  });

  it('prevents MIN_NOISE and MAX_UPGRADEABILITY from collapsing to cheap low-perf builds on high budgets', () => {
    const [balanced] = solver.solve({
      components,
      workload: wl2k,
      budgetVnd: 35_000_000,
      objectivePolicy: 'BEST_BALANCED',
    });
    const [quiet] = solver.solve({
      components,
      workload: wl2k,
      budgetVnd: 35_000_000,
      objectivePolicy: 'MIN_NOISE',
    });
    const [upgrade] = solver.solve({
      components,
      workload: wl2k,
      budgetVnd: 35_000_000,
      objectivePolicy: 'MAX_UPGRADEABILITY',
    });

    expect(quiet!.scores.sQuiet).toBeGreaterThanOrEqual(balanced!.scores.sQuiet);
    expect(quiet!.scores.sPerf).toBeGreaterThanOrEqual(balanced!.scores.sPerf * 0.8);
    expect(upgrade!.scores.sUpgrade).toBeGreaterThanOrEqual(balanced!.scores.sUpgrade);
    expect(upgrade!.scores.sPerf).toBeGreaterThanOrEqual(balanced!.scores.sPerf * 0.8);
  });

  it('does not suggest SWITCH_IGPU for GPU-mandatory high-VRAM workloads like 3d_render_ai', () => {
    const wl3d = SEED_WORKLOADS.find((w) => w.id === '3d_render_ai')!;
    try {
      solver.solve({
        components,
        workload: wl3d,
        budgetVnd: 12_000_000,
        objectivePolicy: 'BEST_BALANCED',
      });
      expect.fail('Expected BUDGET_EXCEEDED');
    } catch (err: unknown) {
      const appErr = err as {
        code: string;
        details: { tradeoffOptions: BudgetTradeoffOption[] };
      };
      expect(appErr.code).toBe('BUDGET_EXCEEDED');
      expect(appErr.details.tradeoffOptions.map((o) => o.id)).not.toContain('SWITCH_IGPU');
      expect(appErr.details.tradeoffOptions.map((o) => o.id)).toContain('INCREASE_BUDGET');
    }
  });

  it('passes VRM/cooler/PSU engineering guard and sBalance >= 75 across workloads and all 5 policies', () => {
    const cases: Array<{ id: string; budget: number; useIgpu?: boolean }> = [
      { id: 'office_igpu', budget: 16_000_000, useIgpu: true },
      { id: 'gaming_2k_aaa', budget: 35_000_000 },
      { id: 'graphic_design_2d', budget: 30_000_000 },
      { id: 'web_dev_docker', budget: 32_000_000 },
      { id: 'video_editing_4k', budget: 42_000_000 },
      { id: '3d_render_ai', budget: 50_000_000 },
    ];
    const policies = [
      'BEST_BALANCED',
      'BEST_PERFORMANCE',
      'BEST_VALUE',
      'MIN_NOISE',
      'MAX_UPGRADEABILITY',
    ] as const;
    const forbidden = new Set([
      'WARN_VRM_CPU_MISMATCH',
      'WARN_COOLER_TDP_MISMATCH',
      'WARN_PSU_HEADROOM_LOW',
    ]);

    for (const c of cases) {
      const wl = SEED_WORKLOADS.find((w) => w.id === c.id)!;
      for (const policy of policies) {
        const [build] = solver.solve({
          components,
          workload: wl,
          budgetVnd: c.budget,
          objectivePolicy: policy,
          useIgpu: c.useIgpu,
          topK: 1,
        });
        expect(
          build!.compatibility.warnings.filter((w) => forbidden.has(w.code)),
        ).toEqual([]);
        expect(build!.scores.sBalance ?? 0).toBeGreaterThanOrEqual(75);
      }
    }
  });

  it('handles broad softPreferences (colorTheme: BLACK + preferredBrand: AMD) on 225-SKU catalog without pool explosion', () => {
    const wl = SEED_WORKLOADS.find((w) => w.id === 'video_editing_4k')!;
    const started = performance.now();
    const [build] = solver.solve({
      components,
      workload: wl,
      budgetVnd: 45_000_000,
      objectivePolicy: 'BEST_BALANCED',
      softPreferences: { preferredBrand: 'AMD', colorTheme: 'BLACK' },
      topK: 1,
    });
    const elapsedMs = performance.now() - started;
    expect(build).toBeDefined();
    expect(build!.compatibility.isCompatible).toBe(true);
    expect(build!.totalPriceVnd).toBeLessThanOrEqual(45_000_000);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('maintains budget monotonicity and avoids BEST_VALUE price cliffs across 15M–100M', () => {
    const wlIds = ['gaming_1080p', 'gaming_2k_aaa', 'graphic_design_2d', 'web_dev_docker', 'office_igpu'];
    const budgets = [15_000_000, 25_000_000, 30_000_000, 35_000_000, 50_000_000, 75_000_000, 100_000_000];
    const cache = new Map<string, { sPerf: number; totalPriceVnd: number }>();

    for (const id of wlIds) {
      const wl = SEED_WORKLOADS.find((w) => w.id === id)!;
      for (const policy of ['BEST_BALANCED', 'BEST_VALUE'] as const) {
        let prev: { budget: number; sPerf: number; total: number } | null = null;
        for (const budget of budgets) {
          let build;
          try {
            [build] = solver.solve({
              components,
              workload: wl,
              budgetVnd: budget,
              objectivePolicy: policy,
              topK: 1,
            });
          } catch {
            continue;
          }
          if (!build) continue;
          cache.set(`${id}|${policy}|${budget}`, {
            sPerf: build.scores.sPerf,
            totalPriceVnd: build.totalPriceVnd,
          });
          if (prev) {
            expect(
              prev.sPerf - build.scores.sPerf,
              `${id}/${policy}: ${prev.budget / 1e6}M (${prev.sPerf}) -> ${budget / 1e6}M (${build.scores.sPerf})`,
            ).toBeLessThanOrEqual(3.0);
          }
          prev = { budget, sPerf: build.scores.sPerf, total: build.totalPriceVnd };
        }
      }

      if (id !== 'office_igpu') {
        for (const budget of budgets) {
          const bal = cache.get(`${id}|BEST_BALANCED|${budget}`);
          const val = cache.get(`${id}|BEST_VALUE|${budget}`);
          if (bal && val) {
            const isCliff =
              val.totalPriceVnd < bal.totalPriceVnd * 0.75 &&
              val.sPerf < bal.sPerf - 10;
            expect(
              isCliff,
              `${id}/${budget / 1e6}M cliff: BAL=${bal.totalPriceVnd} (${bal.sPerf}) vs VAL=${val.totalPriceVnd} (${val.sPerf})`,
            ).toBe(false);
          }
        }
      }
    }
  }, 15_000);

  it('generates verified counterfactual surplus upgrades without FHD monitor mismatch for gaming_2k_aaa and preserves PC on apply', () => {
    const wl = SEED_WORKLOADS.find((w) => w.id === 'gaming_2k_aaa')!;
    const [prevBuild] = solver.solve({
      components,
      workload: wl,
      budgetVnd: 25_000_000,
      objectivePolicy: 'BEST_VALUE',
      topK: 1,
    });
    expect(prevBuild).toBeDefined();
    const advice = prevBuild!.surplusAdvice;
    expect(advice).toBeDefined();
    expect(advice!.recommendedUpgrades.length).toBeGreaterThanOrEqual(1);

    // Must never suggest an FHD monitor for gaming_2k_aaa
    const monUpgrade = advice!.recommendedUpgrades.find((u) => u.id === 'ADD_MONITOR');
    if (monUpgrade) {
      expect(/2k|4k|1440|2160|qhd|uhd/i.test(monUpgrade.label)).toBe(true);
    }

    const first = advice!.recommendedUpgrades[0]!;
    expect(first.action.pinnedSlots).toBeDefined();

    const [nextBuild] = solver.solve({
      components,
      workload: wl,
      budgetVnd: 25_000_000,
      objectivePolicy: 'BEST_VALUE',
      pinnedSlots: first.action.pinnedSlots,
      includeAddons: first.action.includeAddons,
      includePeripherals: first.action.includePeripherals,
      topK: 1,
    });
    expect(nextBuild!.totalPriceVnd).toBe(prevBuild!.totalPriceVnd + first.estimatedDeltaVnd);
    expect(nextBuild!.totalPriceVnd).toBeLessThanOrEqual(25_000_000);
    expect(nextBuild!.compatibility.isCompatible).toBe(true);
    expect(nextBuild!.scores.sPerf).toBeGreaterThanOrEqual(prevBuild!.scores.sPerf);
  });
});
