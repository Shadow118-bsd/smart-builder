import { AppError, UnprocessableAppError } from '../../../shared/errors/app-error.js';
import {
  ENTRY_CHIPSET_RE,
  estimateCoolerTdpWatts,
} from '../../../shared/utils/thermal-tier.js';
import type {
  ComponentCategory,
  ComponentRecord,
  CoreComponentCategory,
  PeripheralComponentCategory,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import { CompatibilityEngine, type BuildAddonInput } from '../../compatibility/index.js';
import {
  ScoringEngine,
  getWorkloadProfile,
  resolveHardwareProfile,
  type ObjectivePolicy,
  type SoftPreferences,
} from '../../scoring/index.js';
import type {
  AddonRequestSpec,
  BudgetSplitSummary,
  BudgetTradeoffOption,
  CandidateBuild,
  ExperienceFilterSpecs,
  SolveRequest,
  SurplusAdvice,
  SurplusUpgradeSuggestion,
} from '../contracts/index.js';
import type { ExpansionComponentCategory } from '../../catalog/contracts/index.js';

const CORE_WITH_GPU_CATEGORIES: CoreComponentCategory[] = [
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'PSU',
  'CASE',
  'COOLER',
  'SSD',
];

const CORE_IGPU_CATEGORIES: CoreComponentCategory[] = [
  'CPU',
  'MAINBOARD',
  'RAM',
  'PSU',
  'CASE',
  'COOLER',
  'SSD',
];

const MID_HIGH_CHIPSETS = ['B550', 'B650', 'B760', 'B850', 'X670', 'X870', 'Z690', 'Z790'];
const ENGINEERING_WARN_CODES = new Set([
  'WARN_VRM_CPU_MISMATCH',
  'WARN_COOLER_TDP_MISMATCH',
  'WARN_PSU_HEADROOM_LOW',
]);
const MAX_CPU_GPU_PAIRS = 28;
const MAX_PLATFORM_VARIANTS = 5;

// Prevents V8 RangeError: Maximum call stack size exceeded on large candidate pools (225+ SKUs)
function minBuildPrice(pool: CandidateBuild[]): number {
  let min = Infinity;
  for (const b of pool) {
    if (b.totalPriceVnd < min) min = b.totalPriceVnd;
  }
  return min;
}

function computeTopsisCloseness(build: CandidateBuild, workload: WorkloadRecord): number {
  const sPerf = build.scores.sPerf;
  const sBal = build.scores.sBalance ?? build.scores.sFit;
  const sVal = build.scores.sValue;

  const wSum = Math.max(0.0001, workload.betaPerf + workload.betaFit + workload.betaValue);
  const wP = workload.betaPerf / wSum;
  const wB = workload.betaFit / wSum;
  const wV = workload.betaValue / wSum;

  const dPlus = Math.sqrt(
    wP * (100 - sPerf) ** 2 + wB * (100 - sBal) ** 2 + wV * (100 - sVal) ** 2,
  );
  const dMinus = Math.sqrt(wP * sPerf ** 2 + wB * sBal ** 2 + wV * sVal ** 2);
  const denom = dPlus + dMinus;
  return denom > 0 ? (dMinus / denom) * 100 : 0;
}

function getObjectiveScore(
  build: CandidateBuild,
  policy: ObjectivePolicy,
  workload: WorkloadRecord,
): number {
  switch (policy) {
    case 'BEST_PERFORMANCE':
      return 0.75 * build.scores.sPerf + 0.25 * (build.scores.sBalance ?? build.scores.sFit);
    case 'BEST_VALUE':
      return 0.75 * build.scores.sValue + 0.25 * (build.scores.sBalance ?? build.scores.sFit);
    case 'MIN_NOISE':
      return 0.55 * build.scores.sQuiet + 0.45 * build.scores.sOverall;
    case 'MAX_UPGRADEABILITY':
      return 0.55 * build.scores.sUpgrade + 0.45 * build.scores.sOverall;
    case 'BEST_BALANCED':
    default:
      return 0.5 * build.scores.sOverall + 0.5 * computeTopsisCloseness(build, workload);
  }
}

function isSoftPreferred(part: ComponentRecord, soft?: SoftPreferences): boolean {
  if (!soft) return false;
  if (
    soft.preferredBrand &&
    soft.preferredBrand.toUpperCase() !== 'ANY' &&
    part.brand.toLowerCase() === soft.preferredBrand.trim().toLowerCase()
  ) {
    return true;
  }
  if (soft.colorTheme && soft.colorTheme !== 'ANY' && part.colorTheme === soft.colorTheme) {
    return true;
  }
  return false;
}

function getBoardVrmTier(part: ComponentRecord): 'ENTRY' | 'MID' | 'HIGH' {
  const upper = part.name.toUpperCase();
  if (/\b(X670|X870|Z690|Z790|Z890)[A-Z0-9-]*\b/.test(upper)) return 'HIGH';
  if (MID_HIGH_CHIPSETS.some((c) => upper.includes(c))) return 'MID';
  if (ENTRY_CHIPSET_RE.test(upper)) return 'ENTRY';
  return 'MID';
}

function getCoolerTdpEstimate(part: ComponentRecord): number {
  return estimateCoolerTdpWatts(part);
}

function skylineDominates(
  better: ComponentRecord,
  worse: ComponentRecord,
  dimensions: Array<{ value: (p: ComponentRecord) => number; mode: 'MIN' | 'MAX' }>,
): boolean {
  let strictlyBetter = false;
  for (const dim of dimensions) {
    const bv = dim.value(better);
    const wv = dim.value(worse);
    if (dim.mode === 'MIN') {
      if (bv > wv) return false;
      if (bv < wv) strictlyBetter = true;
    } else {
      if (bv < wv) return false;
      if (bv > wv) strictlyBetter = true;
    }
  }
  return strictlyBetter || better.id < worse.id;
}

function pruneSkylineByGroup(
  list: ComponentRecord[],
  groupKey: (p: ComponentRecord) => string,
  dimensions: Array<{ value: (p: ComponentRecord) => number; mode: 'MIN' | 'MAX' }>,
  protectedIds: Set<string>,
  soft?: SoftPreferences,
  maxPerGroup = 3,
): ComponentRecord[] {
  const groups = new Map<string, ComponentRecord[]>();
  const kept: ComponentRecord[] = [];
  const keptIds = new Set<string>();

  const keep = (p: ComponentRecord) => {
    if (!keptIds.has(p.id)) {
      kept.push(p);
      keptIds.add(p.id);
    }
  };

  for (const p of list) {
    if (protectedIds.has(p.id) || isSoftPreferred(p, soft)) {
      keep(p);
      continue;
    }
    const key = groupKey(p);
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }

  for (const group of groups.values()) {
    const frontier = group.filter(
      (a) => !group.some((b) => b.id !== a.id && skylineDominates(b, a, dimensions)),
    );
    frontier.sort((a, b) => a.priceVnd - b.priceVnd);
    if (frontier.length <= maxPerGroup) {
      for (const p of frontier) keep(p);
    } else {
      // Sample evenly across the Pareto frontier (cheapest, middle, highest-spec)
      keep(frontier[0]!);
      if (maxPerGroup >= 3) keep(frontier[Math.floor(frontier.length / 2)]!);
      keep(frontier[frontier.length - 1]!);
    }
  }

  return kept;
}

function selectCompactPool(
  list: ComponentRecord[],
  pinnedId: string | undefined,
  soft: SoftPreferences | undefined,
  limit = MAX_PLATFORM_VARIANTS,
  strataKey?: (p: ComponentRecord) => string,
): ComponentRecord[] {
  if (list.length <= limit) return list;
  const sorted = [...list].sort((a, b) => a.priceVnd - b.priceVnd);
  const out: ComponentRecord[] = [];
  const seen = new Set<string>();
  const add = (p: ComponentRecord) => {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  };

  // Always retain pinned & soft-preferred items
  for (const p of sorted) {
    if (p.id === pinnedId || isSoftPreferred(p, soft)) add(p);
  }

  // Stratified representation: pick cheapest representative from distinct feature strata first
  // so large catalogs never drop 32/48/64GB RAM, AIO coolers, Wi-Fi boards, etc.
  if (strataKey) {
    const seenStrata = new Set<string>();
    for (const p of sorted) {
      if (out.length >= limit) break;
      const k = strataKey(p);
      if (!seenStrata.has(k)) {
        seenStrata.add(k);
        add(p);
      }
    }
  }

  for (const p of sorted) {
    if (out.length >= limit) break;
    add(p);
  }
  return out;
}

/**
 * Stage 1: Dynamic Feature-Group Skyline Pareto Pruning —
 * NEVER hardcodes capacity thresholds (16/32/64). Groups dynamically by actual DB specs
 * and retains Pareto-undominated representatives in every compatibility/feature stratum.
 */
function pruneCategory(
  cat: CoreComponentCategory,
  list: ComponentRecord[],
  pinnedId?: string,
  soft?: SoftPreferences,
): ComponentRecord[] {
  const protectedIds = new Set<string>();
  if (pinnedId) protectedIds.add(pinnedId);

  if (list.length <= 6) return list;

  switch (cat) {
    case 'MAINBOARD':
      return pruneSkylineByGroup(
        list,
        (m) =>
          `${m.socket ?? ''}|${m.ramType ?? ''}|${getBoardVrmTier(m)}|${m.hasIntegratedWifi ? 1 : 0}|${m.formFactor ?? ''}`,
        [
          { value: (m) => m.priceVnd, mode: 'MIN' },
          { value: (m) => m.ramSlots ?? 2, mode: 'MAX' },
          { value: (m) => m.availablePcieSlots ?? 1, mode: 'MAX' },
        ],
        protectedIds,
        soft,
        2,
      );
    case 'RAM':
      return pruneSkylineByGroup(
        list,
        (r) =>
          `${r.ramType ?? ''}|${r.ramCapacityGb ?? 0}|${r.ramSticks ?? 1}|${r.isEcc ? 1 : 0}`,
        [
          { value: (r) => r.priceVnd, mode: 'MIN' },
          { value: (r) => r.benchmarkScore ?? 0, mode: 'MAX' },
          { value: (r) => r.ramSpeedMhz ?? 0, mode: 'MAX' },
          { value: (r) => r.casLatency ?? 99, mode: 'MIN' },
        ],
        protectedIds,
        soft,
        3,
      );
    case 'SSD':
      return pruneSkylineByGroup(
        list,
        (s) => `${s.ssdInterface ?? ''}|${s.ssdCapacityGb ?? 0}`,
        [
          { value: (s) => s.priceVnd, mode: 'MIN' },
          { value: (s) => s.benchmarkScore ?? 0, mode: 'MAX' },
        ],
        protectedIds,
        soft,
        2,
      );
    case 'PSU':
      return pruneSkylineByGroup(
        list,
        (p) => `${p.psuWattage ?? 0}|${p.psuEfficiency ?? ''}`,
        [
          { value: (p) => p.priceVnd, mode: 'MIN' },
          { value: (p) => (p.has12vhpwr ? 1 : 0), mode: 'MAX' },
          { value: (p) => p.pcie8PinCount ?? 0, mode: 'MAX' },
        ],
        protectedIds,
        soft,
        2,
      );
    case 'CASE':
      return pruneSkylineByGroup(
        list,
        (c) => `${[...c.supportedFormFactors].sort().join(',')}`,
        [
          { value: (c) => c.priceVnd, mode: 'MIN' },
          { value: (c) => c.maxGpuLengthMm ?? 0, mode: 'MAX' },
          { value: (c) => c.maxCoolerHeightMm ?? 0, mode: 'MAX' },
          { value: (c) => c.driveBays35 ?? 0, mode: 'MAX' },
          { value: (c) => c.maxFans120mm ?? 0, mode: 'MAX' },
        ],
        protectedIds,
        soft,
        3,
      );
    case 'COOLER':
      return pruneSkylineByGroup(
        list,
        (cl) => `${cl.coolerType ?? ''}|${cl.radiatorSizeMm ?? 0}`,
        [
          { value: (cl) => cl.priceVnd, mode: 'MIN' },
          { value: (cl) => cl.coolerHeightMm ?? 999, mode: 'MIN' },
          { value: (cl) => getCoolerTdpEstimate(cl), mode: 'MAX' },
          { value: (cl) => cl.supportedSockets.length, mode: 'MAX' },
        ],
        protectedIds,
        soft,
        2,
      );
    case 'CPU': {
      // Exact Pareto dominance per socket + iGPU flag
      return pruneSkylineByGroup(
        list,
        (p) => `${p.socket ?? ''}|${p.hasIntegratedGpu ? 1 : 0}`,
        [
          { value: (p) => p.priceVnd, mode: 'MIN' },
          { value: (p) => resolveHardwareProfile(p).singleCoreIndex ?? 0, mode: 'MAX' },
          { value: (p) => resolveHardwareProfile(p).multiCoreIndex ?? 0, mode: 'MAX' },
          { value: (p) => resolveHardwareProfile(p).igpuIndex ?? 0, mode: 'MAX' },
        ],
        protectedIds,
        soft,
        6,
      );
    }
    case 'GPU': {
      // Exact Pareto dominance per VRAM tier + CUDA + AV1
      return pruneSkylineByGroup(
        list,
        (p) => {
          const prof = resolveHardwareProfile(p);
          return `${p.vramGb ?? 0}|${prof.hasCuda ? 1 : 0}|${prof.hasHardwareAv1 ? 1 : 0}`;
        },
        [
          { value: (p) => p.priceVnd, mode: 'MIN' },
          { value: (p) => resolveHardwareProfile(p).gaming1080pIndex ?? 0, mode: 'MAX' },
          { value: (p) => resolveHardwareProfile(p).gaming1440pIndex ?? 0, mode: 'MAX' },
          { value: (p) => resolveHardwareProfile(p).creatorComputeIndex ?? 0, mode: 'MAX' },
          { value: (p) => p.gpuLengthMm ?? 999, mode: 'MIN' },
        ],
        protectedIds,
        soft,
        6,
      );
    }
    default:
      return list;
  }
}

function matchesMonitorExperience(m: ComponentRecord, exp?: ExperienceFilterSpecs): boolean {
  if (!exp) return true;
  const res = (m.resolution ?? '').toUpperCase();
  if (exp.minMonitorResolution === '4K' && !res.includes('4K') && !res.includes('2160')) {
    return false;
  }
  if (
    exp.minMonitorResolution === '2K' &&
    !res.includes('2K') &&
    !res.includes('1440') &&
    !res.includes('4K') &&
    !res.includes('2160')
  ) {
    return false;
  }
  if (exp.minMonitorRefreshHz && (m.refreshRateHz ?? 60) < exp.minMonitorRefreshHz) {
    return false;
  }
  if (exp.minMonitorSrgb && (m.srgbCoverage ?? 90) < exp.minMonitorSrgb) {
    return false;
  }
  if (exp.preferIps && !(m.panelType ?? '').toUpperCase().includes('IPS')) {
    return false;
  }
  return true;
}

function rankMonitorsForWorkload(
  monitors: ComponentRecord[],
  workload: WorkloadRecord,
  targetMonitorBudgetVnd: number,
  experienceFilters?: ExperienceFilterSpecs,
): ComponentRecord[] {
  const scoreMonitor = (m: ComponentRecord): number => {
    let score = 0;
    const res = (m.resolution ?? '').toUpperCase();
    const hz = m.refreshRateHz ?? 60;
    const srgb = m.srgbCoverage ?? 90;
    const isIps = (m.panelType ?? '').toUpperCase().includes('IPS');

    if (matchesMonitorExperience(m, experienceFilters)) {
      score += 35;
    }

    if (workload.id === 'video_editing_4k' || workload.id === 'graphic_design_2d') {
      if (srgb >= 99) score += 45;
      if (isIps) score += 20;
      if (res.includes('2K') || res.includes('4K')) score += 25;
    } else if (workload.id === 'gaming_2k_aaa') {
      if (res.includes('2K') || res.includes('1440')) score += 40;
      if (hz >= 144) score += 35;
      if (isIps) score += 15;
    } else if (workload.id === '3d_render_ai') {
      if (res.includes('2K') || res.includes('4K')) score += 35;
      if (srgb >= 99) score += 30;
      if (isIps) score += 20;
    } else {
      if (hz >= 144) score += 30;
      if (isIps) score += 20;
      if (srgb >= 99) score += 15;
    }

    if (m.priceVnd <= targetMonitorBudgetVnd) {
      score += 25;
    } else {
      score -= Math.min(
        35,
        ((m.priceVnd - targetMonitorBudgetVnd) / Math.max(1, targetMonitorBudgetVnd)) * 30,
      );
    }
    return score;
  };

  return [...monitors].sort((a, b) => {
    const diff = scoreMonitor(b) - scoreMonitor(a);
    if (Math.abs(diff) > 0.5) return diff;
    return a.priceVnd - b.priceVnd;
  });
}

function getDiminishingReturnsCaps(workloadId: string): { maxRamGb: number; maxSsdGb: number } {
  switch (workloadId) {
    case 'office_igpu':
      return { maxRamGb: 16, maxSsdGb: 1000 };
    case 'video_editing_4k':
    case '3d_render_ai':
    case 'web_dev_docker':
      return { maxRamGb: 64, maxSsdGb: 4000 };
    case 'gaming_1080p':
    case 'gaming_2k_aaa':
    case 'graphic_design_2d':
    default:
      return { maxRamGb: 32, maxSsdGb: 2000 };
  }
}

function pickAddonCandidate(
  cat: ExpansionComponentCategory,
  activeComponents: ComponentRecord[],
  spec?: AddonRequestSpec,
): { component: ComponentRecord; quantity: number } | null {
  const candidates = activeComponents.filter((c) => c.category === cat);
  if (candidates.length === 0) return null;

  let filtered = candidates;
  if (spec?.keyword) {
    const kw = spec.keyword.toLowerCase();
    const matched = filtered.filter((c) =>
      `${c.name} ${c.expansionType ?? ''}`.toLowerCase().includes(kw),
    );
    if (matched.length > 0) filtered = matched;
  }

  if (cat === 'HDD' && spec?.minCapacityGb) {
    const capMatched = filtered.filter((c) => (c.hddCapacityGb ?? 0) >= spec.minCapacityGb!);
    if (capMatched.length > 0) filtered = capMatched;
  }

  const sorted = [...filtered].sort((a, b) => a.priceVnd - b.priceVnd);
  let picked = sorted[0]!;
  if (cat === 'HDD' && !spec?.minCapacityGb) {
    const oneTbPlus = sorted.find((c) => (c.hddCapacityGb ?? 0) >= 1000);
    if (oneTbPlus) picked = oneTbPlus;
  } else if (cat === 'EXPANSION_CARD' && !spec?.keyword) {
    const wifiCard = sorted.find((c) => /wi-?fi/i.test(`${c.expansionType ?? ''} ${c.name}`));
    if (wifiCard) picked = wifiCard;
  }

  return { component: picked, quantity: Math.max(1, spec?.quantity ?? 1) };
}

function resolveContextualAddons(params: {
  mainboard: ComponentRecord;
  baseAddons: BuildAddonInput[];
  includeAddons: ExpansionComponentCategory[];
  addonSpecs: AddonRequestSpec[];
  activeComponents: ComponentRecord[];
}): { addons: BuildAddonInput[]; notes: string[] } {
  const { mainboard, baseAddons, includeAddons, addonSpecs, activeComponents } = params;
  const addons = [...baseAddons];
  const notes: string[] = [];

  const requestedCats = new Set<ExpansionComponentCategory>(includeAddons);
  for (const s of addonSpecs) requestedCats.add(s.category);

  for (const expCat of requestedCats) {
    // Keep any explicitly pinned addon of this category
    if (addons.some((a) => a.component.category === expCat)) continue;

    const spec = addonSpecs.find((s) => s.category === expCat);

    // Context-aware rule: if Mainboard already has integrated Wi-Fi, skip redundant Wi-Fi card!
    if (expCat === 'EXPANSION_CARD') {
      const wantsWifi = !spec?.keyword || /wi-?fi|không dây/i.test(spec.keyword);
      if (wantsWifi && mainboard.hasIntegratedWifi === true) {
        const picked = pickAddonCandidate(expCat, activeComponents, spec);
        const savedText = picked
          ? `, tiết kiệm ${picked.component.priceVnd.toLocaleString('vi-VN')} ₫`
          : '';
        notes.push(
          `Mainboard ${mainboard.name} đã tích hợp sẵn Wi-Fi nên bỏ qua card Wi-Fi rời${savedText}.`,
        );
        continue;
      }
    }

    const picked = pickAddonCandidate(expCat, activeComponents, spec);
    if (picked) {
      addons.push(picked);
    }
  }

  return { addons, notes };
}

function estimateQuickPerf(
  cpu: ComponentRecord,
  gpu: ComponentRecord | null,
  workloadId: string,
  useIgpuMode: boolean,
): number {
  const wp = getWorkloadProfile(workloadId);
  const cpuProf = resolveHardwareProfile(cpu);
  const gpuProf = gpu ? resolveHardwareProfile(gpu) : null;
  const igpuIdx = cpuProf.igpuIndex ?? 12;

  let score =
    wp.wSingleCore * (cpuProf.singleCoreIndex ?? 45) +
    wp.wMultiCore * (cpuProf.multiCoreIndex ?? 45) +
    wp.wGaming1080 * (useIgpuMode ? igpuIdx : (gpuProf?.gaming1080pIndex ?? 45)) +
    wp.wGaming1440 * (useIgpuMode ? igpuIdx * 0.72 : (gpuProf?.gaming1440pIndex ?? 45)) +
    wp.wCompute * (useIgpuMode ? igpuIdx * 0.65 : (gpuProf?.creatorComputeIndex ?? 45));

  if (!useIgpuMode && wp.preferCuda && gpuProf?.hasCuda) {
    score *= workloadId === '3d_render_ai' ? 1.08 : 1.03;
  }
  return score;
}

export class OptimizationSolver {
  constructor(
    private readonly compatibility = new CompatibilityEngine(),
    private readonly scoring = new ScoringEngine(),
  ) {}

  private findFeasibleBuilds(params: {
    activeComponents: ComponentRecord[];
    workload: WorkloadRecord;
    budgetVnd?: number;
    objectivePolicy?: ObjectivePolicy;
    softPreferences?: SoftPreferences;
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    useIgpuMode: boolean;
    addons: BuildAddonInput[];
    includeAddons?: ExpansionComponentCategory[];
    addonSpecs?: AddonRequestSpec[];
    peripherals: ComponentRecord[];
    budgetSplit?: BudgetSplitSummary;
    throwOnIncomplete: boolean;
  }): CandidateBuild[] {
    const {
      activeComponents,
      workload,
      budgetVnd,
      objectivePolicy = 'BEST_BALANCED',
      softPreferences,
      pinnedSlots,
      useIgpuMode,
      addons: baseAddons,
      includeAddons = [],
      addonSpecs = [],
      peripherals,
      budgetSplit,
      throwOnIncomplete,
    } = params;

    const requiredCats = useIgpuMode ? CORE_IGPU_CATEGORIES : CORE_WITH_GPU_CATEGORIES;
    const byCat = new Map<CoreComponentCategory, ComponentRecord[]>();

    for (const cat of requiredCats) {
      let list = activeComponents.filter((c) => c.category === cat);

      const pinnedId = pinnedSlots?.[cat];
      if (pinnedId) {
        list = list.filter((c) => c.id === pinnedId);
      }

      // Candidate Skipping for CPU / GPU missing benchmark when not estimated (BR-004)
      if (cat === 'CPU' || cat === 'GPU') {
        list = list.filter((c) => c.benchmarkScore !== null || c.isEstimated);
      }

      if (cat === 'CPU' && useIgpuMode) {
        list = list.filter((c) => c.hasIntegratedGpu === true);
      }

      byCat.set(cat, list);
    }

    // Step 1: DATA_INCOMPLETE_ERROR vs pinned slot incompatibility check
    for (const cat of requiredCats) {
      const list = byCat.get(cat) ?? [];
      if (list.length === 0) {
        if (!throwOnIncomplete) return [];
        if (pinnedSlots?.[cat]) {
          throw new UnprocessableAppError(
            'NO_CATALOG_SOLUTION',
            cat === 'CPU' && useIgpuMode
              ? 'Vi xử lý (CPU) bạn đang giữ không có đồ họa tích hợp để chạy chế độ không card rời.'
              : `Linh kiện bạn đang giữ ở khe ${cat} hiện không phù hợp hoặc đã hết hàng trong kho.`,
            { incompatiblePinnedCategory: cat },
          );
        }
        throw new AppError(
          500,
          'DATA_INCOMPLETE_ERROR',
          `Danh mục ${cat} hiện thiếu dữ liệu hợp lệ để tối ưu hóa cấu hình.`,
          { missingCategory: cat },
        );
      }
    }

    // Workload minimum capability filter + diminishing-returns cap for unpinned office_igpu
    const drCaps = getDiminishingReturnsCaps(workload.id);
    const rawCpus = byCat.get('CPU')!;
    const rawMainboards = byCat.get('MAINBOARD')!;
    let rawRams = byCat.get('RAM')!.filter((r) => (r.ramCapacityGb ?? 0) >= workload.minRamGb);
    if (!pinnedSlots?.RAM && workload.id === 'office_igpu') {
      const cappedRams = rawRams.filter((r) => (r.ramCapacityGb ?? 0) <= drCaps.maxRamGb);
      if (cappedRams.length > 0) rawRams = cappedRams;
    }
    const rawGpus = useIgpuMode
      ? [null]
      : byCat.get('GPU')!.filter((g) => (g.vramGb ?? 0) >= workload.minVramGb);
    const rawPsus = byCat.get('PSU')!;
    const rawCases = byCat.get('CASE')!;
    const rawCoolers = byCat.get('COOLER')!;
    let rawSsds = byCat.get('SSD')!.filter((s) => (s.ssdCapacityGb ?? 0) >= workload.minSsdGb);
    if (!pinnedSlots?.SSD && workload.id === 'office_igpu') {
      const cappedSsds = rawSsds.filter((s) => (s.ssdCapacityGb ?? 0) <= drCaps.maxSsdGb);
      if (cappedSsds.length > 0) rawSsds = cappedSsds;
    }

    if (rawRams.length === 0 || rawGpus.length === 0 || rawSsds.length === 0) {
      if (!throwOnIncomplete) return [];
      throw new UnprocessableAppError(
        'NO_CATALOG_SOLUTION',
        'Không tìm thấy linh kiện đáp ứng ngưỡng tối thiểu cho nhu cầu đã chọn.',
      );
    }

    // Stage 1: Category Dominance Pruning
    const cpus = pruneCategory('CPU', rawCpus, pinnedSlots?.CPU, softPreferences);
    const mainboards = pruneCategory('MAINBOARD', rawMainboards, pinnedSlots?.MAINBOARD, softPreferences);
    const rams = pruneCategory('RAM', rawRams, pinnedSlots?.RAM, softPreferences);
    const gpus = useIgpuMode
      ? [null]
      : pruneCategory('GPU', rawGpus as ComponentRecord[], pinnedSlots?.GPU, softPreferences);
    const psus = pruneCategory('PSU', rawPsus, pinnedSlots?.PSU, softPreferences);
    const cases = pruneCategory('CASE', rawCases, pinnedSlots?.CASE, softPreferences);
    const coolers = pruneCategory('COOLER', rawCoolers, pinnedSlots?.COOLER, softPreferences);
    const ssds = pruneCategory('SSD', rawSsds, pinnedSlots?.SSD, softPreferences);

    const baseAddonsPriceVnd = baseAddons.reduce(
      (sum, a) => sum + a.component.priceVnd * Math.max(1, a.quantity),
      0,
    );
    // Lower-bound cost of mandatory non-WiFi requested addons (WiFi may be skipped if Mainboard has integrated Wi-Fi)
    const requestedExpansionCats = new Set<ExpansionComponentCategory>(includeAddons);
    for (const s of addonSpecs) requestedExpansionCats.add(s.category);
    let minMandatoryAddonCost = 0;
    for (const expCat of requestedExpansionCats) {
      if (baseAddons.some((a) => a.component.category === expCat)) continue;
      if (expCat === 'EXPANSION_CARD') continue; // context-dependent on Mainboard Wi-Fi
      const spec = addonSpecs.find((s) => s.category === expCat);
      const picked = pickAddonCandidate(expCat, activeComponents, spec);
      if (picked) minMandatoryAddonCost += picked.component.priceVnd * picked.quantity;
    }
    const addonsPriceVnd = baseAddonsPriceVnd + minMandatoryAddonCost;
    const peripheralsTotalPriceVnd = peripherals.reduce((sum, p) => sum + p.priceVnd, 0);

    // Pre-compute cheapest platform cost per socket for fast upper-bound pruning
    const minSsdPrice = Math.min(...ssds.map((s) => s.priceVnd));
    const minCasePrice = Math.min(...cases.map((c) => c.priceVnd));
    const minPsuPrice = Math.min(...psus.map((p) => p.priceVnd));

    const boardsBySocket = new Map<string, ComponentRecord[]>();
    for (const mb of mainboards) {
      if (!mb.socket) continue;
      const arr = boardsBySocket.get(mb.socket) ?? [];
      arr.push(mb);
      boardsBySocket.set(mb.socket, arr);
    }

    const coolersBySocket = new Map<string, ComponentRecord[]>();
    for (const cl of coolers) {
      for (const sock of cl.supportedSockets) {
        const arr = coolersBySocket.get(sock) ?? [];
        arr.push(cl);
        coolersBySocket.set(sock, arr);
      }
    }

    const ramsByType = new Map<string, ComponentRecord[]>();
    for (const r of rams) {
      if (!r.ramType) continue;
      const arr = ramsByType.get(r.ramType) ?? [];
      arr.push(r);
      ramsByType.set(r.ramType, arr);
    }

    const minPlatformBySocket = new Map<string, number>();
    for (const [sock, sockBoards] of boardsBySocket.entries()) {
      const sockCoolers = coolersBySocket.get(sock);
      if (!sockCoolers || sockCoolers.length === 0) continue;
      const minCoolerPrice = Math.min(...sockCoolers.map((c) => c.priceVnd));
      let minCombo = Infinity;
      for (const mb of sockBoards) {
        const compatRams = mb.ramType
          ? (ramsByType.get(mb.ramType) ?? []).filter((r) => (r.ramSticks ?? 99) <= (mb.ramSlots ?? 0))
          : [];
        if (compatRams.length === 0) continue;
        const minRamPrice = Math.min(...compatRams.map((r) => r.priceVnd));
        const sum = mb.priceVnd + minRamPrice + minCoolerPrice + minCasePrice + minPsuPrice + minSsdPrice;
        if (sum < minCombo) minCombo = sum;
      }
      if (Number.isFinite(minCombo)) minPlatformBySocket.set(sock, minCombo);
    }

    // Stage 3A: Generate & beam-rank (CPU, GPU) pairs
    interface CpuGpuPair {
      cpu: ComponentRecord;
      gpu: ComponentRecord | null;
      quickPerf: number;
      minEstTotal: number;
    }

    const allPairs: CpuGpuPair[] = [];
    for (const cpu of cpus) {
      if (!cpu.socket) continue;
      const minPlat = minPlatformBySocket.get(cpu.socket);
      if (minPlat === undefined) continue;

      for (const gpu of gpus) {
        const minEstTotal =
          cpu.priceVnd +
          (gpu ? gpu.priceVnd : 0) +
          minPlat +
          addonsPriceVnd +
          peripheralsTotalPriceVnd;
        const quickPerf = estimateQuickPerf(cpu, gpu, workload.id, useIgpuMode);
        allPairs.push({ cpu, gpu, quickPerf, minEstTotal });
      }
    }

    if (allPairs.length === 0) {
      if (!throwOnIncomplete) return [];
      throw new UnprocessableAppError(
        'NO_CATALOG_SOLUTION',
        useIgpuMode
          ? 'Không tìm thấy tổ hợp linh kiện dùng đồ họa tích hợp (iGPU) thỏa mãn toàn bộ tiêu chuẩn tương thích trong kho.'
          : 'Không tìm thấy tổ hợp 8 linh kiện nào thỏa mãn toàn bộ tiêu chuẩn tương thích trong kho hiện tại.',
      );
    }

    // Keep top beam pairs within budget + always keep cheapest feasible pairs for exact BUDGET_EXCEEDED reporting
    const withinBudgetPairs = budgetVnd
      ? allPairs.filter((p) => p.minEstTotal <= budgetVnd)
      : allPairs;
    const activePairSource = withinBudgetPairs.length > 0 ? withinBudgetPairs : allPairs;

    activePairSource.sort((a, b) => {
      if (withinBudgetPairs.length === 0) return a.minEstTotal - b.minEstTotal;
      if (objectivePolicy === 'BEST_VALUE') {
        const ratioA = a.quickPerf / Math.max(1, a.minEstTotal / 1_000_000);
        const ratioB = b.quickPerf / Math.max(1, b.minEstTotal / 1_000_000);
        if (Math.abs(ratioB - ratioA) > 0.05) return ratioB - ratioA;
      }
      if (Math.abs(b.quickPerf - a.quickPerf) > 0.5) return b.quickPerf - a.quickPerf;
      return a.minEstTotal - b.minEstTotal;
    });

    const pruneByBudget = Boolean(budgetVnd && withinBudgetPairs.length > 0);
    const budgetCap = pruneByBudget ? (budgetVnd ?? Infinity) : Infinity;
    const isOverBudgetSearch = Boolean(budgetVnd && !pruneByBudget);
    const selectedPairs = isOverBudgetSearch
      ? activePairSource.slice(0, 8)
      : activePairSource.slice(0, MAX_CPU_GPU_PAIRS);
    // Ensure global cheapest pair is always included for accurate minFeasiblePrice reporting
    const cheapestGlobal = [...allPairs].sort((a, b) => a.minEstTotal - b.minEstTotal)[0];
    if (cheapestGlobal && !selectedPairs.includes(cheapestGlobal)) {
      selectedPairs.push(cheapestGlobal);
    }

    // Compact platform pools when catalog is large (stratified by feature groups so 32/48/64GB RAM,
    // AIO coolers, Wi-Fi boards, and high-wattage PSUs are NEVER dropped at scale)
    const ssdChoices = selectCompactPool(
      ssds,
      pinnedSlots?.SSD,
      softPreferences,
      4,
      (s) => `${s.ssdCapacityGb ?? 0}|${s.ssdInterface ?? ''}`,
    ).sort((a, b) => a.priceVnd - b.priceVnd);
    const psuChoices = selectCompactPool(
      psus,
      pinnedSlots?.PSU,
      softPreferences,
      MAX_PLATFORM_VARIANTS + 3,
      (p) => `${p.psuWattage ?? 0}|${p.psuEfficiency ?? ''}`,
    ).sort((a, b) => a.priceVnd - b.priceVnd);
    const caseChoices = selectCompactPool(
      cases,
      pinnedSlots?.CASE,
      softPreferences,
      MAX_PLATFORM_VARIANTS + 3,
      (c) => `${[...c.supportedFormFactors].sort().join(',')}|${c.driveBays35 ?? 0}`,
    ).sort((a, b) => a.priceVnd - b.priceVnd);
    const minSsdChoicePrice = ssdChoices[0]?.priceVnd ?? 0;
    let effectiveCap = budgetCap;

    const feasibleAll: CandidateBuild[] = [];

    // Stage 3B: Complete verified platform builds with Branch-and-Bound & early physical pruning
    for (const pair of selectedPairs) {
      const { cpu, gpu } = pair;
      if (effectiveCap < Infinity && pair.minEstTotal > effectiveCap) {
        continue;
      }
      const basePairPrice =
        cpu.priceVnd + (gpu ? gpu.priceVnd : 0) + peripheralsTotalPriceVnd;

      const rawSockBoards = boardsBySocket.get(cpu.socket!) ?? [];
      const orderedBoards =
        (cpu.tdpWatts ?? 0) >= 105
          ? [...rawSockBoards].sort((a, b) => {
              const va = getBoardVrmTier(a) === 'ENTRY' ? 1 : 0;
              const vb = getBoardVrmTier(b) === 'ENTRY' ? 1 : 0;
              if (va !== vb) return va - vb;
              return a.priceVnd - b.priceVnd;
            })
          : rawSockBoards;
      const sockBoards = selectCompactPool(
        orderedBoards,
        pinnedSlots?.MAINBOARD,
        softPreferences,
        5,
        (m) => `${m.ramType ?? ''}|${getBoardVrmTier(m)}|${m.hasIntegratedWifi ? 1 : 0}`,
      ).sort((a, b) => a.priceVnd - b.priceVnd);
      const sockCoolers = selectCompactPool(
        coolersBySocket.get(cpu.socket!) ?? [],
        pinnedSlots?.COOLER,
        softPreferences,
        6,
        (cl) => `${cl.coolerType ?? ''}|${cl.radiatorSizeMm ?? 0}`,
      ).sort((a, b) => a.priceVnd - b.priceVnd);
      if (sockCoolers.length === 0) continue;
      const minSockCoolerPrice = sockCoolers[0]!.priceVnd;

      for (const mainboard of sockBoards) {
        // Resolve Tier 2 addons IN CONTEXT of this Mainboard (e.g. skip Wi-Fi card if integrated Wi-Fi!)
        const { addons: resolvedAddons, notes: addonNotes } = resolveContextualAddons({
          mainboard,
          baseAddons,
          includeAddons,
          addonSpecs,
          activeComponents,
        });
        const resolvedAddonsPriceVnd = resolvedAddons.reduce(
          (sum, a) => sum + a.component.priceVnd * Math.max(1, a.quantity),
          0,
        );
        const resolvedAddonsWatts = resolvedAddons.reduce((sum, a) => {
          const qty = Math.max(1, a.quantity);
          const w =
            a.component.category === 'HDD'
              ? 8
              : a.component.category === 'CASE_FAN'
                ? 3
                : a.component.category === 'EXPANSION_CARD'
                  ? 10
                  : 0;
          return sum + w * qty;
        }, 0);
        const requiredHddQty = resolvedAddons
          .filter((a) => a.component.category === 'HDD')
          .reduce((s, a) => s + Math.max(1, a.quantity), 0);
        const requiredFanQty = resolvedAddons
          .filter((a) => a.component.category === 'CASE_FAN')
          .reduce((s, a) => s + Math.max(1, a.quantity), 0);
        const requiredPcieQty = resolvedAddons
          .filter((a) => a.component.category === 'EXPANSION_CARD')
          .reduce((s, a) => s + Math.max(1, a.quantity), 0);

        // R10 early pruning on Mainboard PCIe slots
        if (
          requiredPcieQty > 0 &&
          mainboard.availablePcieSlots != null &&
          requiredPcieQty > mainboard.availablePcieSlots
        ) {
          continue;
        }

        const reqWatts =
          (cpu.tdpWatts ?? 0) + (useIgpuMode ? 0 : (gpu?.tdpWatts ?? 0)) + 70 + resolvedAddonsWatts;

        const compatPsusAll = psuChoices.filter((p) => {
          if (p.psuWattage !== null && p.psuWattage < reqWatts) return false;
          if (p.eps8PinCount !== null && p.eps8PinCount < 1) return false;
          if (!useIgpuMode && gpu) {
            if (gpu.has12vhpwr && p.has12vhpwr !== null && p.pcie8PinCount !== null) {
              if (!p.has12vhpwr && p.pcie8PinCount < 2) return false;
            } else if (
              gpu.has12vhpwr === false &&
              gpu.pcie8PinCount !== null &&
              p.pcie8PinCount !== null &&
              p.pcie8PinCount < gpu.pcie8PinCount
            ) {
              return false;
            }
          }
          return true;
        });
        if (compatPsusAll.length === 0) continue;
        // Post-compatibility smart cap: always preserve pinned, cheapest, 1.25x safe headroom & Gold/Platinum,
        // then soft-preferred items without letting soft preferences evict safe headroom options
        const compatPsus: ComponentRecord[] = [];
        const addPsu = (p: ComponentRecord | undefined) => {
          if (p && !compatPsus.some((x) => x.id === p.id)) compatPsus.push(p);
        };
        for (const p of compatPsusAll) {
          if (p.id === pinnedSlots?.PSU) addPsu(p);
        }
        addPsu(compatPsusAll[0]);
        const safeHeadroomW = Math.ceil(reqWatts * 1.25);
        addPsu(compatPsusAll.find((p) => (p.psuWattage ?? 0) >= safeHeadroomW));
        addPsu(
          compatPsusAll.find(
            (p) =>
              /gold|platinum/i.test(p.psuEfficiency ?? '') &&
              (p.psuWattage ?? 0) >= safeHeadroomW,
          ),
        );
        const requiredPsuCount = compatPsus.length;
        for (const p of compatPsusAll) {
          if (isSoftPreferred(p, softPreferences)) addPsu(p);
        }
        const psuCap = Math.min(5, Math.max(3, requiredPsuCount));
        const psuList = compatPsus.slice(0, psuCap).sort((a, b) => a.priceVnd - b.priceVnd);
        const minCompatPsuPrice = psuList[0]!.priceVnd;

        const pairAndAddonsPrice = basePairPrice + resolvedAddonsPriceVnd;

        const compatRams = selectCompactPool(
          (ramsByType.get(mainboard.ramType ?? '') ?? []).filter(
            (r) =>
              r.ramSticks !== null &&
              mainboard.ramSlots !== null &&
              r.ramSticks <= mainboard.ramSlots,
          ),
          pinnedSlots?.RAM,
          softPreferences,
          4,
          (r) => `${r.ramCapacityGb ?? 0}|${r.ramSticks ?? 1}|${r.isEcc ? 1 : 0}`,
        ).sort((a, b) => a.priceVnd - b.priceVnd);
        if (compatRams.length === 0) continue;

        const compatCasesAll = caseChoices.filter((c) => {
          if (
            mainboard.formFactor === null ||
            !c.supportedFormFactors.includes(mainboard.formFactor)
          ) {
            return false;
          }
          if (
            gpu !== null &&
            (gpu.gpuLengthMm === null ||
              c.maxGpuLengthMm === null ||
              gpu.gpuLengthMm > c.maxGpuLengthMm)
          ) {
            return false;
          }
          // R8–R9 early pruning on Case HDD bays & fan mounts
          if (requiredHddQty > 0 && c.driveBays35 != null && requiredHddQty > c.driveBays35) {
            return false;
          }
          if (requiredFanQty > 0 && c.maxFans120mm != null && requiredFanQty > c.maxFans120mm) {
            return false;
          }
          return true;
        });
        if (compatCasesAll.length === 0) continue;
        // Post-compatibility smart cap (<= 3): preserve pinned/preferred, cheapest, best upgradeability
        const compatCases: ComponentRecord[] = [];
        const addCase = (c: ComponentRecord | undefined) => {
          if (c && !compatCases.some((x) => x.id === c.id)) compatCases.push(c);
        };
        for (const c of compatCasesAll) {
          if (c.id === pinnedSlots?.CASE || isSoftPreferred(c, softPreferences)) addCase(c);
        }
        addCase(compatCasesAll[0]);
        addCase(
          [...compatCasesAll].sort(
            (a, b) =>
              (b.driveBays35 ?? 0) * 100 +
              (b.maxGpuLengthMm ?? 0) -
              ((a.driveBays35 ?? 0) * 100 + (a.maxGpuLengthMm ?? 0)),
          )[0],
        );
        for (const c of compatCasesAll) {
          if (compatCases.length >= 3) break;
          addCase(c);
        }
        compatCases.sort((a, b) => a.priceVnd - b.priceVnd);
        const minCasePriceLocal = compatCases[0]!.priceVnd;

        const boardLowerBound =
          pairAndAddonsPrice +
          mainboard.priceVnd +
          compatRams[0]!.priceVnd +
          minCasePriceLocal +
          minSockCoolerPrice +
          minCompatPsuPrice +
          minSsdChoicePrice;
        if (effectiveCap < Infinity && boardLowerBound > effectiveCap) continue;

        for (const ram of compatRams) {
          const ramBase = pairAndAddonsPrice + mainboard.priceVnd + ram.priceVnd;
          if (
            effectiveCap < Infinity &&
            ramBase + minCasePriceLocal + minSockCoolerPrice + minCompatPsuPrice + minSsdChoicePrice >
              effectiveCap
          ) {
            break;
          }

          for (const casePart of compatCases) {
            const compatCoolersAll = sockCoolers.filter((cl) => {
              if (!cl.coolerType) return true;
              if (cl.coolerType === 'AIO') {
                return (
                  cl.radiatorSizeMm === null ||
                  casePart.supportedRadiatorSizesMm.length === 0 ||
                  casePart.supportedRadiatorSizesMm.includes(cl.radiatorSizeMm)
                );
              }
              return (
                cl.coolerHeightMm === null ||
                casePart.maxCoolerHeightMm === null ||
                cl.coolerHeightMm <= casePart.maxCoolerHeightMm
              );
            });
            if (compatCoolersAll.length === 0) continue;
            // Post-compatibility smart cap (<= 3): preserve pinned/preferred, adequate TDP, quietest
            const compatCoolers: ComponentRecord[] = [];
            const addCooler = (cl: ComponentRecord | undefined) => {
              if (cl && !compatCoolers.some((x) => x.id === cl.id)) compatCoolers.push(cl);
            };
            for (const cl of compatCoolersAll) {
              if (cl.id === pinnedSlots?.COOLER || isSoftPreferred(cl, softPreferences)) addCooler(cl);
            }
            if ((cpu.tdpWatts ?? 0) >= 105) {
              addCooler(
                compatCoolersAll.find((cl) => estimateCoolerTdpWatts(cl) >= (cpu.tdpWatts ?? 105)),
              );
            }
            addCooler(compatCoolersAll[0]);
            if (objectivePolicy === 'MIN_NOISE') {
              addCooler(compatCoolersAll.find((cl) => cl.coolerType === 'AIO'));
            }
            addCooler(
              compatCoolersAll.find(
                (cl) => cl.coolerType === 'DUAL_TOWER' || cl.coolerType === 'AIO',
              ),
            );
            for (const cl of compatCoolersAll) {
              if (compatCoolers.length >= 3) break;
              addCooler(cl);
            }
            compatCoolers.sort((a, b) => a.priceVnd - b.priceVnd);

            const caseBase = ramBase + casePart.priceVnd;
            if (
              effectiveCap < Infinity &&
              caseBase + compatCoolers[0]!.priceVnd + minCompatPsuPrice + minSsdChoicePrice > effectiveCap
            ) {
              continue;
            }

            for (const cooler of compatCoolers) {
              const coolerBase = caseBase + cooler.priceVnd;
              if (effectiveCap < Infinity && coolerBase + minCompatPsuPrice + minSsdChoicePrice > effectiveCap) {
                break;
              }

              for (const psu of psuList) {
                const psuBase = coolerBase + psu.priceVnd;
                if (effectiveCap < Infinity && psuBase + minSsdChoicePrice > effectiveCap) {
                  break;
                }

                for (const ssd of ssdChoices) {
                  const totalPriceVnd = psuBase + ssd.priceVnd;
                  if (effectiveCap < Infinity && totalPriceVnd > effectiveCap) {
                    break;
                  }
                  const pcTotalPriceVnd = totalPriceVnd - peripheralsTotalPriceVnd;

                  const compatibility = this.compatibility.evaluate({
                    cpu,
                    mainboard,
                    ram,
                    gpu,
                    psu,
                    casePart,
                    cooler,
                    ssd,
                    useIgpu: useIgpuMode,
                    addons: resolvedAddons,
                    peripherals,
                  });
                  if (!compatibility.isCompatible || compatibility.verificationStatus !== 'VERIFIED') {
                    continue;
                  }

                  const scores = this.scoring.score({
                    cpu,
                    mainboard,
                    ram,
                    gpu,
                    psu,
                    casePart,
                    cooler,
                    ssd,
                    useIgpu: useIgpuMode,
                    addons: resolvedAddons,
                    peripherals,
                    workload,
                    softPreferences,
                    targetBudgetVnd: budgetVnd,
                  });

                  const candidate: CandidateBuild = {
                    slots: { cpu, mainboard, ram, gpu, psu, casePart, cooler, ssd },
                    useIgpu: useIgpuMode,
                    addons: resolvedAddons,
                    peripherals,
                    pcTotalPriceVnd,
                    peripheralsTotalPriceVnd,
                    totalPriceVnd,
                    budgetSplit,
                    compatibility,
                    scores,
                    ...(addonNotes.length > 0 ? { advisoryNotes: [...addonNotes] } : {}),
                  };
                  if (isOverBudgetSearch) {
                    if (totalPriceVnd < effectiveCap) {
                      effectiveCap = totalPriceVnd;
                      feasibleAll.length = 0;
                      feasibleAll.push(candidate);
                    }
                  } else {
                    feasibleAll.push(candidate);
                  }
                }
              }
            }
          }
        }
      }
    }

    return feasibleAll;
  }

  private resolveTwoPhasePeripheralOptions(params: {
    activeComponents: ComponentRecord[];
    workload: WorkloadRecord;
    budgetVnd: number;
    includePeripherals: PeripheralComponentCategory[];
    experienceFilters?: ExperienceFilterSpecs;
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    pinnedPeripheralIds?: string[];
  }): ComponentRecord[][] {
    const {
      activeComponents,
      workload,
      budgetVnd,
      includePeripherals,
      experienceFilters,
      pinnedSlots,
      pinnedPeripheralIds = [],
    } = params;

    const byId = new Map(activeComponents.map((c) => [c.id, c]));
    const pinnedPeriphs: ComponentRecord[] = [];
    const seenIds = new Set<string>();

    for (const id of pinnedPeripheralIds) {
      const part = byId.get(id);
      if (part && !seenIds.has(part.id)) {
        pinnedPeriphs.push(part);
        seenIds.add(part.id);
      }
    }
    const peripheralCats: PeripheralComponentCategory[] = ['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO'];
    for (const cat of peripheralCats) {
      const pinnedId = pinnedSlots?.[cat];
      if (pinnedId && !seenIds.has(pinnedId)) {
        const part = byId.get(pinnedId);
        if (part) {
          pinnedPeriphs.push(part);
          seenIds.add(part.id);
        }
      }
    }

    const fixedPeriphs = [...pinnedPeriphs];
    for (const cat of includePeripherals) {
      if (cat === 'MONITOR') continue;
      if (fixedPeriphs.some((p) => p.category === cat)) continue;
      const pool = activeComponents
        .filter((c) => c.category === cat)
        .sort((a, b) => {
          if (cat === 'MOUSE' && experienceFilters?.preferErgonomicMouse) {
            const aScore = /wireless|không dây|light|nhẹ|ergo|công thái|logitech|razer/i.test(a.name) ? 1 : 0;
            const bScore = /wireless|không dây|light|nhẹ|ergo|công thái|logitech|razer/i.test(b.name) ? 1 : 0;
            if (bScore !== aScore) return bScore - aScore;
          }
          return a.priceVnd - b.priceVnd;
        });
      if (pool[0]) {
        fixedPeriphs.push(pool[0]);
      }
    }

    const needsMonitor =
      includePeripherals.includes('MONITOR') && !fixedPeriphs.some((p) => p.category === 'MONITOR');
    if (!needsMonitor) {
      return [fixedPeriphs];
    }

    const monitors = activeComponents.filter((c) => c.category === 'MONITOR');
    if (monitors.length === 0) {
      return [fixedPeriphs];
    }

    // Stage 2: Adaptive Floor–Cap Monitor Budget Envelope per Workload + Experience Filters
    const wp = getWorkloadProfile(workload.id);
    const targetMonitorBudget = Math.min(
      wp.monitorCapVnd,
      Math.max(wp.monitorFloorVnd, Math.round(budgetVnd * wp.monitorBudgetRatio)),
    );
    const ranked = rankMonitorsForWorkload(
      monitors,
      workload,
      targetMonitorBudget,
      experienceFilters,
    );
    const cheapest = [...monitors].sort((a, b) => a.priceVnd - b.priceVnd)[0]!;

    const candidateMonitors: ComponentRecord[] = [];
    for (const m of ranked) {
      if (!candidateMonitors.some((x) => x.id === m.id)) {
        candidateMonitors.push(m);
      }
      if (candidateMonitors.length >= 2) break;
    }
    if (!candidateMonitors.some((x) => x.id === cheapest.id)) {
      candidateMonitors.push(cheapest);
    }

    return candidateMonitors.map((mon) => [...fixedPeriphs, mon]);
  }

  private applySurplusUpgradeWaterfall(params: {
    build: CandidateBuild;
    activeComponents: ComponentRecord[];
    workload: WorkloadRecord;
    budgetVnd: number;
    objectivePolicy: ObjectivePolicy;
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    softPreferences?: SoftPreferences;
    experienceFilters?: ExperienceFilterSpecs;
  }): CandidateBuild {
    const {
      activeComponents,
      workload,
      budgetVnd,
      objectivePolicy,
      pinnedSlots,
      softPreferences,
      experienceFilters,
    } = params;
    let current = params.build;
    if (objectivePolicy === 'BEST_VALUE') return current;

    let surplus = budgetVnd - current.totalPriceVnd;
    if (surplus < 1_500_000) return current;

    const caps = getDiminishingReturnsCaps(workload.id);
    const notes = [...(current.advisoryNotes ?? [])];

    const tryCandidate = (nextBuild: {
      slots: CandidateBuild['slots'];
      peripherals: ComponentRecord[];
      note: string;
    }): boolean => {
      const pcTotal =
        nextBuild.slots.cpu.priceVnd +
        nextBuild.slots.mainboard.priceVnd +
        nextBuild.slots.ram.priceVnd +
        (nextBuild.slots.gpu ? nextBuild.slots.gpu.priceVnd : 0) +
        nextBuild.slots.psu.priceVnd +
        nextBuild.slots.casePart.priceVnd +
        nextBuild.slots.cooler.priceVnd +
        nextBuild.slots.ssd.priceVnd +
        current.addons.reduce((s, a) => s + a.component.priceVnd * Math.max(1, a.quantity), 0);
      const periphTotal = nextBuild.peripherals.reduce((s, p) => s + p.priceVnd, 0);
      const total = pcTotal + periphTotal;
      if (total > budgetVnd || total <= current.totalPriceVnd) return false;

      const compat = this.compatibility.evaluate({
        ...nextBuild.slots,
        useIgpu: current.useIgpu,
        addons: current.addons,
        peripherals: nextBuild.peripherals,
      });
      if (
        !compat.isCompatible ||
        compat.verificationStatus !== 'VERIFIED' ||
        compat.warnings.some((w) => ENGINEERING_WARN_CODES.has(w.code))
      ) {
        return false;
      }

      const scores = this.scoring.score({
        ...nextBuild.slots,
        useIgpu: current.useIgpu,
        addons: current.addons,
        peripherals: nextBuild.peripherals,
        workload,
        softPreferences,
        targetBudgetVnd: budgetVnd,
      });
      if (objectivePolicy !== 'BEST_PERFORMANCE' && (scores.sBalance ?? scores.sFit) < 78) {
        return false;
      }

      notes.push(nextBuild.note);
      current = {
        ...current,
        slots: nextBuild.slots,
        peripherals: nextBuild.peripherals,
        pcTotalPriceVnd: pcTotal,
        peripheralsTotalPriceVnd: periphTotal,
        totalPriceVnd: total,
        compatibility: compat,
        scores,
        advisoryNotes: notes,
      };
      surplus = budgetVnd - current.totalPriceVnd;
      return true;
    };

    // 1. Upgrade Monitor (if included & not pinned)
    const curMonitor = current.peripherals.find((p) => p.category === 'MONITOR');
    if (curMonitor && !pinnedSlots?.MONITOR && surplus >= 1_500_000) {
      const betterMonitors = rankMonitorsForWorkload(
        activeComponents.filter(
          (c) =>
            c.category === 'MONITOR' &&
            c.id !== curMonitor.id &&
            c.priceVnd > curMonitor.priceVnd &&
            c.priceVnd - curMonitor.priceVnd <= surplus,
        ),
        workload,
        curMonitor.priceVnd + surplus,
        experienceFilters,
      );
      const bestMon = betterMonitors[0];
      if (bestMon) {
        const nextPeriphs = current.peripherals.map((p) => (p.id === curMonitor.id ? bestMon : p));
        tryCandidate({
          slots: current.slots,
          peripherals: nextPeriphs,
          note: `Tận dụng ngân sách dư để nâng màn hình lên ${bestMon.name} (+${(bestMon.priceVnd - curMonitor.priceVnd).toLocaleString('vi-VN')} ₫).`,
        });
      }
    }

    // 2. Upgrade SSD within diminishing-returns cap
    if (!pinnedSlots?.SSD && (current.slots.ssd.ssdCapacityGb ?? 0) < caps.maxSsdGb) {
      const ssdUpgrades = activeComponents
        .filter(
          (c) =>
            c.category === 'SSD' &&
            c.id !== current.slots.ssd.id &&
            (c.ssdCapacityGb ?? 0) > (current.slots.ssd.ssdCapacityGb ?? 0) &&
            (c.ssdCapacityGb ?? 0) <= caps.maxSsdGb &&
            c.priceVnd > current.slots.ssd.priceVnd &&
            c.priceVnd - current.slots.ssd.priceVnd <= surplus,
        )
        .sort((a, b) => (b.ssdCapacityGb ?? 0) - (a.ssdCapacityGb ?? 0) || a.priceVnd - b.priceVnd);
      if (ssdUpgrades[0]) {
        const delta = ssdUpgrades[0].priceVnd - current.slots.ssd.priceVnd;
        tryCandidate({
          slots: { ...current.slots, ssd: ssdUpgrades[0] },
          peripherals: current.peripherals,
          note: `Nâng cấp SSD lên ${ssdUpgrades[0].name} (+${delta.toLocaleString('vi-VN')} ₫) để thêm không gian lưu trữ.`,
        });
      }
    }

    // 3. Upgrade RAM within diminishing-returns cap
    if (!pinnedSlots?.RAM && (current.slots.ram.ramCapacityGb ?? 0) < caps.maxRamGb) {
      const ramUpgrades = activeComponents
        .filter(
          (c) =>
            c.category === 'RAM' &&
            c.id !== current.slots.ram.id &&
            c.ramType === current.slots.mainboard.ramType &&
            (c.ramSticks ?? 99) <= (current.slots.mainboard.ramSlots ?? 0) &&
            (c.ramCapacityGb ?? 0) > (current.slots.ram.ramCapacityGb ?? 0) &&
            (c.ramCapacityGb ?? 0) <= caps.maxRamGb &&
            c.priceVnd > current.slots.ram.priceVnd &&
            c.priceVnd - current.slots.ram.priceVnd <= surplus,
        )
        .sort((a, b) => (b.ramCapacityGb ?? 0) - (a.ramCapacityGb ?? 0) || a.priceVnd - b.priceVnd);
      if (ramUpgrades[0]) {
        const delta = ramUpgrades[0].priceVnd - current.slots.ram.priceVnd;
        tryCandidate({
          slots: { ...current.slots, ram: ramUpgrades[0] },
          peripherals: current.peripherals,
          note: `Nâng cấp RAM lên ${ramUpgrades[0].name} (+${delta.toLocaleString('vi-VN')} ₫) cho đa nhiệm mượt hơn.`,
        });
      }
    }

    // 4. Upgrade PSU efficiency / headroom (Bronze -> Gold) if meaningful surplus remains
    if (!pinnedSlots?.PSU && surplus >= 500_000) {
      const curGold = /gold|platinum/i.test(current.slots.psu.psuEfficiency ?? '');
      if (!curGold) {
        const psuUpgrades = activeComponents
          .filter(
            (c) =>
              c.category === 'PSU' &&
              c.id !== current.slots.psu.id &&
              /gold|platinum/i.test(c.psuEfficiency ?? '') &&
              (c.psuWattage ?? 0) >= (current.slots.psu.psuWattage ?? 0) &&
              c.priceVnd > current.slots.psu.priceVnd &&
              c.priceVnd - current.slots.psu.priceVnd <= surplus,
          )
          .sort((a, b) => a.priceVnd - b.priceVnd);
        if (psuUpgrades[0]) {
          const delta = psuUpgrades[0].priceVnd - current.slots.psu.priceVnd;
          tryCandidate({
            slots: { ...current.slots, psu: psuUpgrades[0] },
            peripherals: current.peripherals,
            note: `Nâng nguồn lên ${psuUpgrades[0].name} (${psuUpgrades[0].psuEfficiency}) (+${delta.toLocaleString('vi-VN')} ₫) để máy bền và tiết kiệm điện hơn.`,
          });
        }
      }
    }

    return current;
  }

  private buildSurplusAdvice(params: {
    build: CandidateBuild;
    budgetVnd: number;
    workload: WorkloadRecord;
    activeComponents: ComponentRecord[];
  }): SurplusAdvice | null {
    const { build, budgetVnd, workload, activeComponents } = params;
    const surplusVnd = budgetVnd - build.totalPriceVnd;
    if (surplusVnd <= 0) return null;
    const surplusRatioPct = Math.round((surplusVnd / Math.max(1, budgetVnd)) * 100);
    if (surplusVnd < 3_000_000 && surplusRatioPct < 12) return null;

    const recommendedUpgrades: SurplusUpgradeSuggestion[] = [];
    const hasMonitor = build.peripherals.some((p) => p.category === 'MONITOR');
    if (!hasMonitor) {
      const wp = getWorkloadProfile(workload.id);
      const bestMon = rankMonitorsForWorkload(
        activeComponents.filter((c) => c.category === 'MONITOR' && c.priceVnd <= surplusVnd),
        workload,
        Math.min(surplusVnd, wp.monitorCapVnd),
      )[0];
      if (bestMon) {
        recommendedUpgrades.push({
          id: 'ADD_MONITOR',
          label: `Thêm màn hình ${bestMon.name}`,
          estimatedDeltaVnd: bestMon.priceVnd,
          action: { includePeripherals: ['MONITOR'] },
        });
      }
    }

    const hasHdd = build.addons.some((a) => a.component.category === 'HDD');
    if (!hasHdd) {
      const hdd = pickAddonCandidate('HDD', activeComponents);
      if (hdd && hdd.component.priceVnd <= surplusVnd) {
        recommendedUpgrades.push({
          id: 'ADD_HDD',
          label: `Thêm ổ lưu trữ ${hdd.component.name}`,
          estimatedDeltaVnd: hdd.component.priceVnd,
          action: { includeAddons: ['HDD'] },
        });
      }
    }

    const totalM = (build.totalPriceVnd / 1_000_000).toFixed(1).replace('.0', '');
    const savedM = (surplusVnd / 1_000_000).toFixed(1).replace('.0', '');
    return {
      surplusVnd,
      surplusRatioPct,
      message: `Cấu hình ${totalM} triệu đã đạt mức tối ưu hợp lý cho nhu cầu "${workload.name}" từ kho hiện tại — bạn tiết kiệm được ${savedM} triệu (${surplusRatioPct}% ngân sách). Không cần chi thêm vào phần cứng dư thừa.`,
      recommendedUpgrades: recommendedUpgrades.slice(0, 2),
    };
  }

  private buildTradeoffOptions(params: {
    activeComponents: ComponentRecord[];
    workload: WorkloadRecord;
    budgetVnd: number;
    minFeasiblePriceVnd: number;
    useIgpuMode: boolean;
    addons: BuildAddonInput[];
    peripherals: ComponentRecord[];
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    softPreferences?: SoftPreferences;
  }): BudgetTradeoffOption[] {
    const {
      activeComponents,
      workload,
      budgetVnd,
      minFeasiblePriceVnd,
      useIgpuMode,
      addons,
      peripherals,
      pinnedSlots,
      softPreferences,
    } = params;
    const options: BudgetTradeoffOption[] = [];

    if (!useIgpuMode && workload.minVramGb < 12) {
      const igpuCandidates = this.findFeasibleBuilds({
        activeComponents,
        workload: { ...workload, minVramGb: 0 },
        softPreferences,
        pinnedSlots: pinnedSlots ? { ...pinnedSlots, GPU: undefined } : undefined,
        useIgpuMode: true,
        addons,
        peripherals,
        throwOnIncomplete: false,
      });
      if (igpuCandidates.length > 0) {
        const minIgpuPrice = Math.min(...igpuCandidates.map((b) => b.totalPriceVnd));
        options.push({
          id: 'SWITCH_IGPU',
          title: 'Lắp nền tảng đồ họa tích hợp (iGPU) trước, gắn card rời sau',
          description:
            minIgpuPrice <= budgetVnd
              ? 'Chưa gắn card rời ngay để dùng cơ bản trong tầm tiền hiện tại; sau này có thêm ngân sách chỉ cần lắp thêm card rời.'
              : 'Giảm đáng kể chi phí ban đầu bằng CPU có đồ họa tích hợp và sẵn sàng gắn card rời khi cần.',
          estimatedPriceVnd: minIgpuPrice,
          deltaFromBudgetVnd: minIgpuPrice - budgetVnd,
          recommendedAction: { useIgpu: true },
        });
      }
    }

    if (peripherals.length > 0) {
      const pcOnlyCandidates = this.findFeasibleBuilds({
        activeComponents,
        workload,
        softPreferences,
        pinnedSlots,
        useIgpuMode,
        addons,
        peripherals: [],
        throwOnIncomplete: false,
      });
      if (pcOnlyCandidates.length > 0) {
        const minPcOnlyPrice = Math.min(...pcOnlyCandidates.map((b) => b.totalPriceVnd));
        options.push({
          id: 'DETACH_PERIPHERALS',
          title: 'Ưu tiên ngân sách cho Thùng PC (tách riêng Màn hình & Ngoại vi)',
          description:
            'Tập trung toàn bộ ngân sách hiện có cho linh kiện lõi PC để đảm bảo hiệu năng mượt mà, sau đó chọn màn hình riêng.',
          estimatedPriceVnd: minPcOnlyPrice,
          deltaFromBudgetVnd: minPcOnlyPrice - budgetVnd,
          recommendedAction: { includePeripherals: [] },
        });
      }
    }

    const deficitVnd = minFeasiblePriceVnd - budgetVnd;
    options.push({
      id: 'INCREASE_BUDGET',
      title: `Nâng ngân sách thêm ${deficitVnd.toLocaleString('vi-VN')} ₫`,
      description: `Giữ nguyên cấu hình đạt chuẩn tối thiểu cho nhu cầu đã chọn ở mức ${minFeasiblePriceVnd.toLocaleString('vi-VN')} ₫.`,
      estimatedPriceVnd: minFeasiblePriceVnd,
      deltaFromBudgetVnd: deficitVnd,
      recommendedAction: { updatedBudgetVnd: minFeasiblePriceVnd },
    });

    return options.slice(0, 3);
  }

  solve(req: SolveRequest): CandidateBuild[] {
    const {
      components,
      workload,
      budgetVnd,
      objectivePolicy,
      softPreferences,
      pinnedSlots,
      pinnedAddons = [],
      pinnedPeripheralIds = [],
      includeAddons = [],
      addonSpecs = [],
      includePeripherals = [],
      experienceFilters,
      inStockOnly = true,
      topK = 1,
    } = req;

    const useIgpuMode = Boolean(
      req.useIgpu || (workload.id === 'office_igpu' && !pinnedSlots?.GPU),
    );

    const activeComponents = components.filter(
      (c) => c.isActive && c.priceVnd > 0 && (!inStockOnly || c.stockQuantity > 0),
    );
    const byId = new Map(activeComponents.map((c) => [c.id, c]));

    // Only keep explicitly PINNED Tier 2 addons here; requested includeAddons/addonSpecs
    // are resolved CONTEXTUALLY inside findFeasibleBuilds after selecting Mainboard & Case!
    const baseAddons: BuildAddonInput[] = [];
    for (const item of pinnedAddons) {
      const part = byId.get(item.componentId);
      if (part) baseAddons.push({ component: part, quantity: Math.max(1, item.quantity) });
    }
    for (const expCat of ['HDD', 'CASE_FAN', 'EXPANSION_CARD'] as const) {
      const pinnedId = pinnedSlots?.[expCat];
      if (pinnedId && !baseAddons.some((a) => a.component.id === pinnedId)) {
        const part = byId.get(pinnedId);
        if (part) baseAddons.push({ component: part, quantity: 1 });
      }
    }

    // Stage 2: Adaptive Floor–Cap Peripheral Sets with experience filters
    const peripheralOptions = this.resolveTwoPhasePeripheralOptions({
      activeComponents,
      workload,
      budgetVnd,
      includePeripherals,
      experienceFilters,
      pinnedSlots,
      pinnedPeripheralIds,
    });

    let bestWithinBudget: CandidateBuild[] = [];
    let bestFeasiblePool: CandidateBuild[] = [];
    let selectedPeripherals: ComponentRecord[] = peripheralOptions[0] ?? [];

    for (const periphSet of peripheralOptions) {
      const peripheralsPrice = periphSet.reduce((sum, p) => sum + p.priceVnd, 0);
      const selectedMonitor = periphSet.find((p) => p.category === 'MONITOR');
      const budgetSplit: BudgetSplitSummary | undefined =
        periphSet.length > 0
          ? {
              totalBudgetVnd: budgetVnd,
              pcBudgetVnd: Math.max(0, budgetVnd - peripheralsPrice),
              peripheralsBudgetVnd: peripheralsPrice,
              phase1SelectedMonitorId: selectedMonitor?.id,
            }
          : undefined;

      const feasibleAll = this.findFeasibleBuilds({
        activeComponents,
        workload,
        budgetVnd,
        objectivePolicy,
        softPreferences,
        pinnedSlots,
        useIgpuMode,
        addons: baseAddons,
        includeAddons,
        addonSpecs,
        peripherals: periphSet,
        budgetSplit,
        throwOnIncomplete: true,
      });

      if (feasibleAll.length > 0 && bestFeasiblePool.length === 0) {
        bestFeasiblePool = feasibleAll;
        selectedPeripherals = periphSet;
      }

      const within = feasibleAll.filter((b) => b.totalPriceVnd <= budgetVnd);
      if (within.length > 0) {
        bestWithinBudget = within;
        selectedPeripherals = periphSet;
        break;
      }

      if (feasibleAll.length > 0 && bestFeasiblePool.length > 0) {
        const currMin = minBuildPrice(feasibleAll);
        const prevMin = minBuildPrice(bestFeasiblePool);
        if (currMin < prevMin) {
          bestFeasiblePool = feasibleAll;
          selectedPeripherals = periphSet;
        }
      }
    }

    if (bestFeasiblePool.length === 0) {
      throw new UnprocessableAppError(
        'NO_CATALOG_SOLUTION',
        useIgpuMode
          ? 'Không tìm thấy tổ hợp linh kiện dùng đồ họa tích hợp (iGPU) thỏa mãn toàn bộ tiêu chuẩn tương thích trong kho.'
          : 'Không tìm thấy tổ hợp 8 linh kiện nào thỏa mãn toàn bộ tiêu chuẩn tương thích trong kho hiện tại.',
      );
    }

    if (bestWithinBudget.length === 0) {
      const minFeasiblePrice = minBuildPrice(bestFeasiblePool);
      const deficitVnd = minFeasiblePrice - budgetVnd;
      const tradeoffOptions = this.buildTradeoffOptions({
        activeComponents,
        workload,
        budgetVnd,
        minFeasiblePriceVnd: minFeasiblePrice,
        useIgpuMode,
        addons: baseAddons,
        peripherals: selectedPeripherals,
        pinnedSlots,
        softPreferences,
      });

      throw new UnprocessableAppError(
        'BUDGET_EXCEEDED',
        `Ngân sách hiện tại thấp hơn cấu hình đạt chuẩn tối thiểu. Cần bổ sung thêm ${deficitVnd.toLocaleString('vi-VN')} VND.`,
        {
          budgetVnd,
          minFeasiblePriceVnd: minFeasiblePrice,
          deficitVnd,
          tradeoffOptions,
        },
      );
    }

    let withinBudget = bestWithinBudget;

    // Universal engineering quality gate: never pick VRM-throttled, cooler-starved, or PSU-tight builds
    // when a clean build exists within the same budget.
    const cleanEngineering = withinBudget.filter(
      (b) => !b.compatibility.warnings.some((w) => ENGINEERING_WARN_CODES.has(w.code)),
    );
    if (cleanEngineering.length > 0) {
      withinBudget = cleanEngineering;
    }

    // Non-compensatory balanced guard: avoid severe CPU-GPU bottleneck unless user explicitly requested BEST_PERFORMANCE
    if (objectivePolicy !== 'BEST_PERFORMANCE') {
      const balancedPool = withinBudget.filter((b) => (b.scores.sBalance ?? b.scores.sFit) >= 78);
      if (balancedPool.length > 0) {
        withinBudget = balancedPool;
      }
    }

    if (objectivePolicy === 'BEST_VALUE') {
      const wellBalanced = withinBudget.filter((b) => (b.scores.sBalance ?? b.scores.sFit) >= 80);
      if (wellBalanced.length > 0) {
        withinBudget = wellBalanced;
      } else {
        const highFit = withinBudget.filter((b) => b.scores.sFit >= 85);
        if (highFit.length > 0) withinBudget = highFit;
      }
    }

    // Stage 4 & 5: Rank & select topK (default 1 optimal build per spec)
    withinBudget.sort((a, b) => {
      const diff =
        getObjectiveScore(b, objectivePolicy, workload) -
        getObjectiveScore(a, objectivePolicy, workload);
      if (Math.abs(diff) > 0.01) return diff;
      return a.totalPriceVnd - b.totalPriceVnd;
    });

    const selected: CandidateBuild[] = [];
    const seenPairs = new Set<string>();
    for (const item of withinBudget) {
      const pairKey = `${item.slots.cpu.id}:${item.slots.gpu?.id ?? 'IGPU'}`;
      if (!seenPairs.has(pairKey)) {
        seenPairs.add(pairKey);
        selected.push(item);
        if (selected.length >= topK) break;
      }
    }
    if (selected.length < topK) {
      for (const item of withinBudget) {
        if (!selected.includes(item)) {
          selected.push(item);
          if (selected.length >= topK) break;
        }
      }
    }

    return selected.map((item) => {
      const upgraded = this.applySurplusUpgradeWaterfall({
        build: item,
        activeComponents,
        workload,
        budgetVnd,
        objectivePolicy,
        pinnedSlots,
        softPreferences,
        experienceFilters,
      });
      const surplusAdvice = this.buildSurplusAdvice({
        build: upgraded,
        budgetVnd,
        workload,
        activeComponents,
      });
      return {
        ...upgraded,
        ...(surplusAdvice ? { surplusAdvice } : {}),
      };
    });
  }
}
