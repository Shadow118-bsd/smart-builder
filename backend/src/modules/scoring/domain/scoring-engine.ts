import type { ComponentRecord } from '../../catalog/contracts/index.js';
import type {
  PartialScoringInput,
  ScoreBreakdown,
  ScoringAddonInput,
  ScoringInput,
  WorkloadMetrics,
} from '../contracts/index.js';

const BASELINE_CPU_BENCH = 12000;
const BASELINE_GPU_BENCH = 8800;
const BASELINE_VALUE_K = 24;

const MID_HIGH_CHIPSETS = ['B550', 'B650', 'B760', 'B850', 'X670', 'X870', 'Z690', 'Z790'];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function sumAddonsPrice(addons?: ScoringAddonInput[]): number {
  return (addons ?? []).reduce((sum, a) => sum + a.component.priceVnd * Math.max(1, a.quantity), 0);
}

function sumAddonsWatts(addons?: ScoringAddonInput[]): number {
  return (addons ?? []).reduce((sum, a) => {
    const qty = Math.max(1, a.quantity);
    if (a.component.category === 'HDD') return sum + 8 * qty;
    if (a.component.category === 'CASE_FAN') return sum + 3 * qty;
    if (a.component.category === 'EXPANSION_CARD') return sum + 10 * qty;
    return sum;
  }, 0);
}

function computeWorkloadMetrics(params: {
  cpuBench: number;
  effectiveGpuBench: number;
  ramGb: number;
  estimatedWatts: number;
  sQuiet: number;
  useIgpuMode: boolean;
}): WorkloadMetrics {
  const cpuRatio = params.cpuBench / BASELINE_CPU_BENCH;
  const gpuRatio = params.effectiveGpuBench / BASELINE_GPU_BENCH;

  const fps1080p = Math.round(
    clamp(112 * (0.35 * cpuRatio + 0.65 * gpuRatio), 24, 360),
  );
  const fps2k = Math.round(
    clamp(78 * (0.22 * cpuRatio + 0.78 * gpuRatio), 14, 240),
  );
  const ramFactor = params.ramGb >= 32 ? 1.08 : params.ramGb >= 16 ? 1.0 : 0.88;
  const render4kScore = Math.round(
    clamp(55 * (0.55 * cpuRatio + 0.45 * gpuRatio) * ramFactor, 10, 100),
  );
  const noiseDb = round2(clamp(46 - (params.sQuiet - 50) * 0.24, 26, 48));

  let bottleneckPct = 0;
  let bottleneckSide: 'CPU' | 'GPU' | 'BALANCED' = 'BALANCED';
  if (!params.useIgpuMode && cpuRatio > 0 && gpuRatio > 0) {
    const rawDiff = (Math.abs(cpuRatio - gpuRatio) / Math.max(cpuRatio, gpuRatio)) * 100;
    bottleneckPct = Math.min(60, Math.round(rawDiff));
    if (rawDiff > 15) {
      bottleneckSide = cpuRatio < gpuRatio ? 'CPU' : 'GPU';
    }
  }

  return {
    fps1080p,
    fps2k,
    render4kScore,
    estimatedWatts: Math.round(params.estimatedWatts),
    noiseDb,
    bottleneckPct,
    bottleneckSide,
  };
}

export class ScoringEngine {
  score(input: ScoringInput): ScoreBreakdown {
    const {
      cpu,
      mainboard,
      ram,
      gpu,
      psu,
      casePart,
      cooler,
      ssd,
      useIgpu,
      addons,
      peripherals,
      workload,
      softPreferences,
    } = input;

    const useIgpuMode = Boolean(useIgpu && !gpu);
    const corePriceVnd =
      cpu.priceVnd +
      mainboard.priceVnd +
      ram.priceVnd +
      (gpu ? gpu.priceVnd : 0) +
      psu.priceVnd +
      casePart.priceVnd +
      cooler.priceVnd +
      ssd.priceVnd;
    const addonsPriceVnd = sumAddonsPrice(addons);
    // BR-003: Exclude Tier 3 peripherals from PC P/P denominator (S_Value)
    const pcTotalPriceVnd = corePriceVnd + addonsPriceVnd;
    const peripheralsTotalPriceVnd = (peripherals ?? []).reduce((sum, p) => sum + p.priceVnd, 0);

    const cpuBench = cpu.benchmarkScore ?? 0;
    const effectiveGpuBench = useIgpuMode
      ? (cpu.igpuBenchmarkScore ?? 0)
      : (gpu?.benchmarkScore ?? 0);

    const rawPerf =
      50 *
      (workload.alphaCpu * (cpuBench / BASELINE_CPU_BENCH) +
        (1 - workload.alphaCpu) * (effectiveGpuBench / BASELINE_GPU_BENCH));
    const sPerf = round2(clamp(rawPerf, 0, 100));

    const pcTotalMillion = Math.max(0.1, pcTotalPriceVnd / 1_000_000);
    const sValue = round2(clamp((sPerf / pcTotalMillion) * BASELINE_VALUE_K, 0, 100));

    // Dynamic weighted S_Fit
    let fitWeightedSum = 0;
    let fitWeightTotal = 0;
    let psuLoadPercent: number | null = null;
    let systemWattage: number | null = null;
    const addonWatts = sumAddonsWatts(addons);

    const gpuTdpKnown = useIgpuMode || (gpu !== null && gpu !== undefined && gpu.tdpWatts !== null);
    if (psu.psuWattage !== null && cpu.tdpWatts !== null && gpuTdpKnown) {
      const gpuTdp = useIgpuMode ? 0 : (gpu?.tdpWatts ?? 0);
      systemWattage = cpu.tdpWatts + gpuTdp + 70 + addonWatts;
      const loadRatio = systemWattage / psu.psuWattage;
      psuLoadPercent = Math.round(loadRatio * 100);
      let sPsu = 0;
      if (loadRatio >= 0.5 && loadRatio <= 0.7) sPsu = 100;
      else if (loadRatio > 0.7 && loadRatio <= 0.85) sPsu = 90;
      else if (loadRatio > 0.85 && loadRatio <= 1.0) sPsu = 60;
      else if (loadRatio < 0.5) sPsu = 75;
      else sPsu = 0;

      fitWeightedSum += 40 * sPsu;
      fitWeightTotal += 40;
    }

    // s_ram (w2 = 30, always active)
    const ramGb = ram.ramCapacityGb ?? 0;
    const sRam = ramGb > workload.minRamGb ? 100 : ramGb === workload.minRamGb ? 90 : 40;
    fitWeightedSum += 30 * sRam;
    fitWeightTotal += 30;

    // s_brand (w3 = 15, active if preferredBrand specified)
    const prefBrand = softPreferences?.preferredBrand?.trim();
    if (prefBrand && prefBrand.toUpperCase() !== 'ANY') {
      const target = prefBrand.toLowerCase();
      const allParts = [cpu, mainboard, ram, gpu, psu, casePart, cooler, ssd].filter(
        (p): p is ComponentRecord => Boolean(p),
      );
      const matchesBrand = allParts.some((p) => p.brand.toLowerCase() === target);
      const sBrand = matchesBrand ? 100 : 70;
      fitWeightedSum += 15 * sBrand;
      fitWeightTotal += 15;
    }

    // s_color (w4 = 15, active if colorTheme != ANY)
    const prefColor = softPreferences?.colorTheme;
    if (prefColor && prefColor !== 'ANY') {
      const visibleParts = [casePart, mainboard, gpu, ram, cooler].filter(
        (p): p is ComponentRecord => Boolean(p),
      );
      const matchCount = visibleParts.filter((p) => p.colorTheme === prefColor).length;
      const sColor = matchCount >= Math.ceil(visibleParts.length / 2) ? 100 : 70;
      fitWeightedSum += 15 * sColor;
      fitWeightTotal += 15;
    }

    const sFit = round2(fitWeightTotal > 0 ? fitWeightedSum / fitWeightTotal : 0);
    const sOverall = round2(
      workload.betaPerf * sPerf + workload.betaFit * sFit + workload.betaValue * sValue,
    );

    // S_Quiet (0.6 cooler + 0.4 psu)
    const sCoolerQuiet =
      cooler.coolerType === 'AIO' ? 100 : cooler.coolerType === 'DUAL_TOWER' ? 85 : 70;
    const loadPct = psuLoadPercent ?? 70;
    const isGold = psu.psuEfficiency === 'GOLD';
    const sPsuQuiet = isGold ? (loadPct <= 60 ? 100 : 85) : loadPct <= 75 ? 80 : 70;
    const sQuiet = round2(0.6 * sCoolerQuiet + 0.4 * sPsuQuiet);

    // S_Upgrade (0.4 psu headroom + 0.3 ram expand + 0.3 main tier)
    const headroom =
      psu.psuWattage !== null && systemWattage !== null ? psu.psuWattage - systemWattage : 100;
    const sPsuHeadroom = headroom >= 250 ? 100 : headroom >= 150 ? 80 : 60;
    const freeSlots = Math.max(0, (mainboard.ramSlots ?? 2) - (ram.ramSticks ?? 2));
    const sRamExpand = freeSlots >= 2 ? 100 : freeSlots === 1 ? 75 : 50;
    const upperName = mainboard.name.toUpperCase();
    const sMainTier = MID_HIGH_CHIPSETS.some((c) => upperName.includes(c)) ? 100 : 60;
    const sUpgrade = round2(0.4 * sPsuHeadroom + 0.3 * sRamExpand + 0.3 * sMainTier);

    const estimatedWatts =
      systemWattage ??
      (cpu.tdpWatts ?? 65) + (useIgpuMode ? 0 : (gpu?.tdpWatts ?? 150)) + 70 + addonWatts;

    const metrics = computeWorkloadMetrics({
      cpuBench,
      effectiveGpuBench,
      ramGb,
      estimatedWatts,
      sQuiet,
      useIgpuMode,
    });

    return {
      sPerf,
      sValue,
      sFit,
      sOverall,
      sQuiet,
      sUpgrade,
      psuLoadPercent,
      hasEstimatedBenchmark: [cpu, gpu].filter((p): p is ComponentRecord => Boolean(p)).some((p) => p.isEstimated),
      benchmarkStatus: 'FULL',
      pcTotalPriceVnd,
      peripheralsTotalPriceVnd,
      metrics,
    };
  }

  /**
   * Partial Live Benchmark for Custom Workbench when only a subset of core slots are filled.
   */
  evaluatePartial(input: PartialScoringInput): ScoreBreakdown {
    const useIgpuMode = Boolean(input.useIgpu && !input.gpu);
    if (
      input.cpu &&
      input.mainboard &&
      input.ram &&
      (useIgpuMode || input.gpu) &&
      input.psu &&
      input.casePart &&
      input.cooler &&
      input.ssd
    ) {
      return this.score({
        cpu: input.cpu,
        mainboard: input.mainboard,
        ram: input.ram,
        gpu: input.gpu ?? null,
        psu: input.psu,
        casePart: input.casePart,
        cooler: input.cooler,
        ssd: input.ssd,
        useIgpu: useIgpuMode,
        addons: input.addons,
        peripherals: input.peripherals,
        workload: input.workload,
        softPreferences: input.softPreferences,
      });
    }

    const coreParts = [
      input.cpu,
      input.mainboard,
      input.ram,
      input.gpu,
      input.psu,
      input.casePart,
      input.cooler,
      input.ssd,
    ].filter((p): p is ComponentRecord => Boolean(p));

    const pcTotalPriceVnd =
      coreParts.reduce((sum, p) => sum + p.priceVnd, 0) + sumAddonsPrice(input.addons);
    const peripheralsTotalPriceVnd = (input.peripherals ?? []).reduce((sum, p) => sum + p.priceVnd, 0);

    // Interpolate missing CPU or GPU benchmark safely from available hardware
    let cpuBench = input.cpu?.benchmarkScore ?? null;
    let effectiveGpuBench = useIgpuMode
      ? (input.cpu?.igpuBenchmarkScore ?? null)
      : (input.gpu?.benchmarkScore ?? null);

    if (cpuBench === null && effectiveGpuBench !== null) {
      cpuBench = Math.round((effectiveGpuBench / BASELINE_GPU_BENCH) * BASELINE_CPU_BENCH);
    } else if (effectiveGpuBench === null && cpuBench !== null) {
      effectiveGpuBench = useIgpuMode
        ? Math.round(BASELINE_GPU_BENCH * 0.28)
        : Math.round((cpuBench / BASELINE_CPU_BENCH) * BASELINE_GPU_BENCH);
    }

    const safeCpuBench = cpuBench ?? 0;
    const safeGpuBench = effectiveGpuBench ?? 0;

    const rawPerf =
      safeCpuBench > 0 || safeGpuBench > 0
        ? 50 *
          (input.workload.alphaCpu * (safeCpuBench / BASELINE_CPU_BENCH) +
            (1 - input.workload.alphaCpu) * (safeGpuBench / BASELINE_GPU_BENCH))
        : 0;
    const sPerf = round2(clamp(rawPerf, 0, 100));

    // Estimate projected PC price when partially built to avoid inflated P/P on 1-part builds
    const projectedPcMillion = Math.max(12, pcTotalPriceVnd / 1_000_000);
    const sValue = sPerf > 0 ? round2(clamp((sPerf / projectedPcMillion) * BASELINE_VALUE_K, 0, 100)) : 0;

    const addonWatts = sumAddonsWatts(input.addons);
    const estimatedWatts =
      (input.cpu?.tdpWatts ?? 65) +
      (useIgpuMode ? 0 : (input.gpu?.tdpWatts ?? 150)) +
      70 +
      addonWatts;
    const psuLoadPercent =
      input.psu?.psuWattage && input.psu.psuWattage > 0
        ? Math.round((estimatedWatts / input.psu.psuWattage) * 100)
        : null;

    const ramGb = input.ram?.ramCapacityGb ?? input.workload.minRamGb;
    const sRam = ramGb > input.workload.minRamGb ? 100 : ramGb === input.workload.minRamGb ? 90 : 40;
    const sFit = round2(sRam);
    const sOverall = round2(
      input.workload.betaPerf * sPerf + input.workload.betaFit * sFit + input.workload.betaValue * sValue,
    );

    const sCoolerQuiet =
      input.cooler?.coolerType === 'AIO' ? 100 : input.cooler?.coolerType === 'DUAL_TOWER' ? 85 : 75;
    const sPsuQuiet = input.psu?.psuEfficiency === 'GOLD' ? 92 : 78;
    const sQuiet = round2(0.6 * sCoolerQuiet + 0.4 * sPsuQuiet);

    const sMainTier =
      input.mainboard && MID_HIGH_CHIPSETS.some((c) => input.mainboard!.name.toUpperCase().includes(c))
        ? 100
        : 70;
    const sUpgrade = round2(sMainTier);

    const metrics = computeWorkloadMetrics({
      cpuBench: safeCpuBench || BASELINE_CPU_BENCH * 0.5,
      effectiveGpuBench: safeGpuBench || BASELINE_GPU_BENCH * 0.5,
      ramGb,
      estimatedWatts,
      sQuiet,
      useIgpuMode,
    });

    return {
      sPerf,
      sValue,
      sFit,
      sOverall,
      sQuiet,
      sUpgrade,
      psuLoadPercent,
      hasEstimatedBenchmark: coreParts.some((p) => p.isEstimated),
      benchmarkStatus: 'PARTIAL_LIVE',
      pcTotalPriceVnd,
      peripheralsTotalPriceVnd,
      metrics,
    };
  }
}
