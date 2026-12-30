import type { ComponentRecord, WorkloadRecord } from '../../catalog/contracts/index.js';
import type {
  BudgetAllocationBreakdown,
  PartialScoringInput,
  ScoreBreakdown,
  ScoringAddonInput,
  ScoringInput,
  WorkloadMetrics,
} from '../contracts/index.js';
import {
  BASELINE_CPU_BENCH,
  BASELINE_GPU_BENCH,
  getWorkloadProfile,
  resolveHardwareProfile,
} from './benchmark-profiles.js';

const BASELINE_VALUE_K = 24;
const MID_HIGH_CHIPSETS = ['B550', 'B650', 'B760', 'B850', 'X670', 'X870', 'Z690', 'Z790'];
const ENTRY_CHIPSET_RE = /\b(H610|A520|A620|H510)[A-Z0-9-]*\b/i;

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
  cpuSingleIdx: number;
  cpuMultiIdx: number;
  gpu1080Idx: number;
  gpu1440Idx: number;
  gpuComputeIdx: number;
  ramGb: number;
  estimatedWatts: number;
  sQuiet: number;
  useIgpuMode: boolean;
}): WorkloadMetrics {
  // Normalize against baseline index = 50 (ratio = 1.0)
  const cpuSingleRatio = params.cpuSingleIdx / 50;
  const cpuMultiRatio = params.cpuMultiIdx / 50;
  const gpu1080Ratio = params.gpu1080Idx / 50;
  const gpu1440Ratio = params.gpu1440Idx / 50;
  const gpuComputeRatio = params.gpuComputeIdx / 50;

  const fps1080p = Math.round(
    clamp(112 * (0.35 * cpuSingleRatio + 0.65 * gpu1080Ratio), 24, 380),
  );
  const fps2k = Math.round(
    clamp(78 * (0.2 * cpuSingleRatio + 0.8 * gpu1440Ratio), 14, 240),
  );
  const ramFactor = params.ramGb >= 64 ? 1.14 : params.ramGb >= 32 ? 1.08 : params.ramGb >= 16 ? 1.0 : 0.88;
  const render4kScore = Math.round(
    clamp(55 * (0.5 * cpuMultiRatio + 0.5 * gpuComputeRatio) * ramFactor, 10, 100),
  );
  const noiseDb = round2(clamp(46 - (params.sQuiet - 50) * 0.24, 26, 48));

  const cpuBalanceRatio = (cpuSingleRatio + cpuMultiRatio) / 2;
  const gpuBalanceRatio = (gpu1080Ratio + gpu1440Ratio) / 2;

  let bottleneckPct = 0;
  let bottleneckSide: 'CPU' | 'GPU' | 'BALANCED' = 'BALANCED';
  if (!params.useIgpuMode && cpuBalanceRatio > 0 && gpuBalanceRatio > 0) {
    const rawDiff =
      (Math.abs(cpuBalanceRatio - gpuBalanceRatio) / Math.max(cpuBalanceRatio, gpuBalanceRatio)) *
      100;
    bottleneckPct = Math.min(60, Math.round(rawDiff));
    if (rawDiff > 15) {
      bottleneckSide = cpuBalanceRatio < gpuBalanceRatio ? 'CPU' : 'GPU';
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

function buildBudgetAllocation(params: {
  cpuPrice: number;
  gpuPrice: number;
  pcTotalPrice: number;
  peripheralsPrice: number;
}): BudgetAllocationBreakdown {
  const grandTotal = Math.max(1, params.pcTotalPrice + params.peripheralsPrice);
  const cpuPct = Math.round((params.cpuPrice / grandTotal) * 100);
  const gpuPct = Math.round((params.gpuPrice / grandTotal) * 100);
  const peripheralsPct = params.peripheralsPrice > 0
    ? Math.round((params.peripheralsPrice / grandTotal) * 100)
    : 0;
  const platformPct = Math.max(0, 100 - cpuPct - gpuPct - peripheralsPct);
  return { cpuPct, gpuPct, platformPct, peripheralsPct };
}

function formatSsdLabel(ssdGb: number): string {
  if (ssdGb >= 2000 && ssdGb % 1000 === 0) return `${ssdGb / 1000}TB`;
  if (ssdGb >= 1000 && ssdGb % 1000 === 0) return `${ssdGb / 1000}TB`;
  if (ssdGb >= 1024 && ssdGb % 1024 === 0) return `${ssdGb / 1024}TB`;
  return `${ssdGb}GB`;
}

function buildExplanation(params: {
  cpu: ComponentRecord;
  mainboard: ComponentRecord;
  cooler: ComponentRecord;
  gpu: ComponentRecord | null | undefined;
  ram: ComponentRecord;
  psu: ComponentRecord;
  ssd: ComponentRecord;
  workload: WorkloadRecord;
  useIgpuMode: boolean;
  psuLoadPercent: number | null;
  metrics: WorkloadMetrics;
}): { rationale: string; pros: string[]; tradeoffs: string[] } {
  const { cpu, mainboard, cooler, gpu, ram, psu, ssd, workload, useIgpuMode, psuLoadPercent, metrics } = params;

  const pros: string[] = [];
  const tradeoffs: string[] = [];
  const ramGb = ram.ramCapacityGb ?? 0;
  const vramGb = gpu?.vramGb ?? 0;
  const ssdGb = ssd.ssdCapacityGb ?? 0;
  const ssdLabel = ssdGb > 0 ? formatSsdLabel(ssdGb) : 'hiện tại';
  const workloadName = workload.name || workload.id;
  const isGamingWorkload =
    workload.id === 'gaming_1080p' || workload.id === 'gaming_2k_aaa';

  // 1. Direct, zero-fluff summary translated into plain user experience
  let rationale = '';
  if (useIgpuMode) {
    rationale = `Không gắn card rời, chạy bằng đồ họa tích hợp sẵn của ${cpu.name} — đáp ứng mượt tác vụ văn phòng, học tập, duyệt web nhiều tab; tiêu thụ điện thấp (~${metrics.estimatedWatts}W).`;
  } else if (isGamingWorkload) {
    rationale = `Ước tính ~${metrics.fps1080p} FPS Full HD và ~${metrics.fps2k} FPS ở 2K Cao cho ${workloadName}; tổng điện tiêu thụ ~${metrics.estimatedWatts}W.`;
  } else {
    rationale = `Điểm xử lý ${metrics.render4kScore}/100 cho ${workloadName} (RAM ${ramGb}GB, SSD ${ssdLabel}${gpu ? `, ${gpu.name}` : ''}); tổng điện tiêu thụ ~${metrics.estimatedWatts}W.`;
  }

  // 2. Concrete facts that actually pass meaningful thresholds
  if (!useIgpuMode && metrics.bottleneckPct <= 12) {
    pros.push(
      `CPU và card đồ họa xứng đôi (lệch chỉ ${metrics.bottleneckPct}%), không bị tình trạng món mạnh phải chờ món yếu.`,
    );
  }
  if (ramGb >= Math.max(workload.minRamGb, 32)) {
    pros.push(
      `RAM ${ramGb}GB dư dả cho ${workloadName}, mở nhiều phần mềm nặng và tab trình duyệt cùng lúc không bị giật.`,
    );
  }
  if (!useIgpuMode && vramGb >= 12) {
    pros.push(
      `Card có ${vramGb}GB bộ nhớ hình ảnh (VRAM), xử lý mượt màn 2K/4K và hạn chế tràn bộ nhớ.`,
    );
  }
  if (ssdGb >= 1000) {
    pros.push(
      `Ổ cứng SSD ${ssdLabel} đủ cài Windows, ứng dụng và khoảng ${ssdGb >= 2000 ? '15–20' : '8–10'} game nặng.`,
    );
  }
  if (psuLoadPercent !== null && psuLoadPercent <= 72) {
    pros.push(
      `Nguồn ${psu.psuWattage ?? ''}W chỉ chạy khoảng ${psuLoadPercent}% tải — máy bền và còn dư điện để nâng cấp card sau này.`,
    );
  }
  if (metrics.noiseDb <= 35) {
    pros.push(`Độ ồn ước tính ~${Math.round(metrics.noiseDb)} dB, chạy khá êm trong phòng kín.`);
  }

  // 3. Candid limitations & concrete caveats
  if (useIgpuMode) {
    tradeoffs.push(
      'Không có card đồ họa rời nên không chơi được game 3D nặng hay dựng phim 4K nhiều hiệu ứng; muốn nâng cấp sau chỉ cần gắn thêm card rời.',
    );
  } else if (metrics.bottleneckSide === 'CPU') {
    tradeoffs.push(
      `CPU đang yếu hơn card đồ họa khoảng ${metrics.bottleneckPct}% — card chưa phát huy hết sức ở màn Full HD; muốn hết nghẽn nên nâng CPU hoặc chơi ở màn 2K.`,
    );
  } else if (metrics.bottleneckSide === 'GPU') {
    tradeoffs.push(
      `Card đồ họa là phần yếu hơn trong bộ máy (lệch ~${metrics.bottleneckPct}%) — khi chơi game nặng hoặc render 3D sẽ bị giới hạn bởi card trước tiên.`,
    );
  }
  if (ramGb > 0 && ramGb < workload.minRamGb) {
    tradeoffs.push(
      `RAM ${ramGb}GB đang thấp hơn mức nên có (${workload.minRamGb}GB) cho ${workloadName} — mở nhiều tác vụ nặng cùng lúc dễ bị chậm.`,
    );
  }
  if (
    !useIgpuMode &&
    gpu &&
    vramGb > 0 &&
    vramGb <= 8 &&
    (workload.minVramGb >= 10 || workload.id === 'gaming_2k_aaa' || workload.id === '3d_render_ai')
  ) {
    tradeoffs.push(
      `Card chỉ có ${vramGb}GB VRAM — dễ thiếu bộ nhớ hình ảnh khi bật đồ họa cao ở màn 2K/4K hoặc chạy tác vụ 3D/AI nặng.`,
    );
  }
  if (ssdGb > 0 && ssdGb <= 512) {
    tradeoffs.push(
      `Ổ cứng SSD ${ssdGb}GB sẽ nhanh đầy nếu cài nhiều game nặng (70–120GB/game) hoặc lưu video gốc.`,
    );
  }
  if (psuLoadPercent !== null && psuLoadPercent > 78) {
    tradeoffs.push(
      `Bộ nguồn đang gánh ${psuLoadPercent}% công suất — ít khoảng dư, nếu sau này nâng card mạnh hơn sẽ phải đổi nguồn.`,
    );
  }
  if ((cpu.tdpWatts ?? 0) >= 105 && ENTRY_CHIPSET_RE.test(mainboard.name)) {
    tradeoffs.push(
      `CPU tỏa nhiệt cao (${cpu.tdpWatts}W) ghép với Mainboard phổ thông (${mainboard.name}) dễ nóng mạch VRM khi tải nặng; nên ưu tiên dòng B/X/Z.`,
    );
  }
  if (
    (cpu.tdpWatts ?? 0) >= 105 &&
    cooler.coolerType &&
    cooler.coolerType !== 'AIO' &&
    cooler.coolerType !== 'DUAL_TOWER'
  ) {
    tradeoffs.push(
      `Tản khí đơn (${cooler.name}) hơi yếu cho CPU ${cpu.tdpWatts}W; nên nâng lên tản tháp đôi hoặc AIO để máy mát hơn.`,
    );
  }
  if (metrics.noiseDb >= 40) {
    tradeoffs.push(`Khi chạy nặng quạt máy sẽ nghe khá rõ (~${Math.round(metrics.noiseDb)} dB).`);
  }

  if (pros.length === 0) {
    pros.push(`Đủ 8/8 linh kiện lõi đúng chuẩn kỹ thuật, tổng tải điện ước tính ${metrics.estimatedWatts}W.`);
  }
  if (tradeoffs.length === 0) {
    tradeoffs.push(`Không phát hiện điểm nghẽn hay thiếu hụt đáng kể nào trong tầm giá và nhu cầu ${workloadName}.`);
  }

  return { rationale, pros: pros.slice(0, 3), tradeoffs: tradeoffs.slice(0, 3) };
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
      targetBudgetVnd,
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

    const wp = getWorkloadProfile(workload);
    const cpuProf = resolveHardwareProfile(cpu);
    const gpuProf = gpu ? resolveHardwareProfile(gpu) : null;

    const cpuSingleIdx = cpuProf.singleCoreIndex ?? ((cpu.benchmarkScore ?? 0) / BASELINE_CPU_BENCH) * 50;
    const cpuMultiIdx = cpuProf.multiCoreIndex ?? ((cpu.benchmarkScore ?? 0) / BASELINE_CPU_BENCH) * 50;
    const igpuIdx =
      cpuProf.igpuIndex ?? ((cpu.igpuBenchmarkScore ?? 0) / BASELINE_GPU_BENCH) * 50;

    const gpu1080Idx = useIgpuMode
      ? igpuIdx
      : (gpuProf?.gaming1080pIndex ?? ((gpu?.benchmarkScore ?? 0) / BASELINE_GPU_BENCH) * 50);
    const gpu1440Idx = useIgpuMode
      ? igpuIdx * 0.72
      : (gpuProf?.gaming1440pIndex ?? ((gpu?.benchmarkScore ?? 0) / BASELINE_GPU_BENCH) * 50);
    const gpuComputeIdx = useIgpuMode
      ? igpuIdx * 0.65
      : (gpuProf?.creatorComputeIndex ?? ((gpu?.benchmarkScore ?? 0) / BASELINE_GPU_BENCH) * 50);

    // Multi-dimensional workload performance (exact 50 for baseline i5-12400F + RTX 3060 on gaming_1080p)
    let rawPerf =
      wp.wSingleCore * cpuSingleIdx +
      wp.wMultiCore * cpuMultiIdx +
      wp.wGaming1080 * gpu1080Idx +
      wp.wGaming1440 * gpu1440Idx +
      wp.wCompute * gpuComputeIdx;

    // Apply realistic VRAM & CUDA modifiers on high-demand workloads
    if (!useIgpuMode && gpu && wp.recommendedVramGb >= 12) {
      const vram = gpu.vramGb ?? 0;
      if (vram >= 16) rawPerf *= 1.05;
      else if (vram >= 12) rawPerf *= 1.0;
      else rawPerf *= 0.9;
    }
    if (!useIgpuMode && wp.preferCuda && gpuProf?.hasCuda) {
      rawPerf *= workload.id === '3d_render_ai' ? 1.08 : 1.03;
    }

    const sPerf = round2(clamp(rawPerf, 0, 100));

    // S_Value: Exclude Tier 3 peripherals strictly (BR-003)
    const pcTotalMillion = Math.max(0.1, pcTotalPriceVnd / 1_000_000);
    const baseValue = clamp((sPerf / pcTotalMillion) * BASELINE_VALUE_K, 0, 100);
    // When targetBudgetVnd is provided by Solver, blend slight budget utilization bonus
    // so high-budget balanced queries don't lazily collapse to a much weaker cheap build.
    let sValue = round2(baseValue);
    if (targetBudgetVnd && targetBudgetVnd > 0) {
      const pcBudgetVnd = Math.max(1_000_000, targetBudgetVnd - peripheralsTotalPriceVnd);
      const util = pcTotalPriceVnd / pcBudgetVnd;
      const utilScore =
        util >= 0.85 && util <= 1.0 ? 100 : util >= 0.7 ? 84 : util >= 0.55 ? 68 : 55;
      sValue = round2(clamp(0.75 * baseValue + 0.25 * utilScore, 0, 100));
    }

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
      else if (loadRatio > 0.7 && loadRatio <= 0.8) sPsu = 90;
      else if (loadRatio > 0.8 && loadRatio <= 1.0) sPsu = 50;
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
      cpuSingleIdx,
      cpuMultiIdx,
      gpu1080Idx,
      gpu1440Idx,
      gpuComputeIdx,
      ramGb,
      estimatedWatts,
      sQuiet,
      useIgpuMode,
    });

    // Nonlinear balance pillar penalizing CPU-GPU mismatch > 15%
    const bottleneckPenalty =
      metrics.bottleneckPct <= 12
        ? 0
        : metrics.bottleneckPct <= 25
          ? (metrics.bottleneckPct - 12) * 1.4
          : 18 + (metrics.bottleneckPct - 25) * 2.2;
    const vrmPenalty =
      (cpu.tdpWatts ?? 0) >= 105 && ENTRY_CHIPSET_RE.test(mainboard.name) ? 16 : 0;
    const thermalPenalty =
      (cpu.tdpWatts ?? 0) >= 105 &&
      cooler.coolerType &&
      cooler.coolerType !== 'AIO' &&
      cooler.coolerType !== 'DUAL_TOWER'
        ? 12
        : 0;
    const sBalance = round2(
      clamp(0.65 * sFit + 0.35 * (100 - bottleneckPenalty) - vrmPenalty - thermalPenalty, 0, 100),
    );

    const sOverall = round2(
      clamp(
        workload.betaPerf * sPerf +
          workload.betaFit * sBalance +
          workload.betaValue * sValue,
        0,
        100,
      ),
    );

    const budgetAllocation = buildBudgetAllocation({
      cpuPrice: cpu.priceVnd,
      gpuPrice: gpu ? gpu.priceVnd : 0,
      pcTotalPrice: pcTotalPriceVnd,
      peripheralsPrice: peripheralsTotalPriceVnd,
    });

    const explanation = buildExplanation({
      cpu,
      mainboard,
      cooler,
      gpu,
      ram,
      psu,
      ssd,
      workload,
      useIgpuMode,
      psuLoadPercent,
      metrics,
    });

    return {
      sPerf,
      sValue,
      sFit,
      sOverall,
      sQuiet,
      sUpgrade,
      sBalance,
      psuLoadPercent,
      hasEstimatedBenchmark: [cpu, gpu]
        .filter((p): p is ComponentRecord => Boolean(p))
        .some((p) => p.isEstimated || resolveHardwareProfile(p).confidence === 'ESTIMATED'),
      benchmarkStatus: 'FULL',
      pcTotalPriceVnd,
      peripheralsTotalPriceVnd,
      metrics,
      budgetAllocation,
      rationale: explanation.rationale,
      pros: explanation.pros,
      tradeoffs: explanation.tradeoffs,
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

    const wp = getWorkloadProfile(input.workload);
    const cpuProf = input.cpu ? resolveHardwareProfile(input.cpu) : null;
    const gpuProf = input.gpu ? resolveHardwareProfile(input.gpu) : null;

    let cpuSingleIdx = cpuProf?.singleCoreIndex ?? null;
    let cpuMultiIdx = cpuProf?.multiCoreIndex ?? null;
    let gpu1080Idx = useIgpuMode
      ? (cpuProf?.igpuIndex ?? null)
      : (gpuProf?.gaming1080pIndex ?? null);
    let gpu1440Idx = useIgpuMode
      ? cpuProf?.igpuIndex !== undefined
        ? cpuProf.igpuIndex * 0.72
        : null
      : (gpuProf?.gaming1440pIndex ?? null);
    let gpuComputeIdx = useIgpuMode
      ? cpuProf?.igpuIndex !== undefined
        ? cpuProf.igpuIndex * 0.65
        : null
      : (gpuProf?.creatorComputeIndex ?? null);

    // Interpolate missing half safely
    if (cpuSingleIdx === null && gpu1080Idx !== null) {
      cpuSingleIdx = gpu1080Idx;
      cpuMultiIdx = gpu1080Idx;
    } else if (gpu1080Idx === null && cpuSingleIdx !== null) {
      gpu1080Idx = useIgpuMode ? 14 : cpuSingleIdx;
      gpu1440Idx = useIgpuMode ? 10 : cpuSingleIdx;
      gpuComputeIdx = useIgpuMode ? 9 : cpuSingleIdx;
    }

    const safeSingle = cpuSingleIdx ?? 0;
    const safeMulti = cpuMultiIdx ?? safeSingle;
    const safe1080 = gpu1080Idx ?? 0;
    const safe1440 = gpu1440Idx ?? safe1080;
    const safeCompute = gpuComputeIdx ?? safe1080;

    const rawPerf =
      safeSingle > 0 || safe1080 > 0
        ? wp.wSingleCore * safeSingle +
          wp.wMultiCore * safeMulti +
          wp.wGaming1080 * safe1080 +
          wp.wGaming1440 * safe1440 +
          wp.wCompute * safeCompute
        : 0;
    const sPerf = round2(clamp(rawPerf, 0, 100));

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
      cpuSingleIdx: safeSingle || 25,
      cpuMultiIdx: safeMulti || 25,
      gpu1080Idx: safe1080 || 25,
      gpu1440Idx: safe1440 || 25,
      gpuComputeIdx: safeCompute || 25,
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
      sBalance: sFit,
      psuLoadPercent,
      hasEstimatedBenchmark: coreParts.some((p) => p.isEstimated),
      benchmarkStatus: 'PARTIAL_LIVE',
      pcTotalPriceVnd,
      peripheralsTotalPriceVnd,
      metrics,
    };
  }
}
