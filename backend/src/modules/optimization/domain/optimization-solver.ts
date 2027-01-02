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

function rankByParetoKnee(
  pool: CandidateBuild[],
  budgetVnd: number,
  workload: WorkloadRecord,
): CandidateBuild[] {
  if (pool.length <= 1) return pool;

  const byObjective = (a: CandidateBuild, b: CandidateBuild) => {
    const diff =
      getObjectiveScore(b, 'BEST_VALUE', workload) -
      getObjectiveScore(a, 'BEST_VALUE', workload);
    if (Math.abs(diff) > 0.01) return diff;
    return a.totalPriceVnd - b.totalPriceVnd;
  };

  // Step 1: Extract exact 2D Pareto Frontier (Price asc, Performance desc)
  const sorted = [...pool].sort((a, b) => {
    if (a.totalPriceVnd !== b.totalPriceVnd) return a.totalPriceVnd - b.totalPriceVnd;
    const perfDiff = b.scores.sPerf - a.scores.sPerf;
    if (Math.abs(perfDiff) > 0.01) return perfDiff;
    return (b.scores.sBalance ?? b.scores.sFit) - (a.scores.sBalance ?? a.scores.sFit);
  });

  const frontier: CandidateBuild[] = [];
  let bestPerf = -Infinity;
  for (const b of sorted) {
    if (frontier.length === 0 || b.scores.sPerf > bestPerf + 0.05) {
      frontier.push(b);
      bestPerf = b.scores.sPerf;
    }
  }

  const maxPerf = frontier[frontier.length - 1]!.scores.sPerf;
  const effectiveCeiling = Math.min(budgetVnd, frontier[frontier.length - 1]!.totalPriceVnd);

  // Step 2: Focus Kneedle on the tier-relevant frontier segment to avoid distorting chord slope
  let tierFrontier = frontier.filter(
    (b) => b.scores.sPerf >= maxPerf * 0.85 && b.totalPriceVnd >= effectiveCeiling * 0.6,
  );
  if (tierFrontier.length === 0) {
    tierFrontier = frontier.filter((b) => b.scores.sPerf >= maxPerf * 0.85);
  }
  if (tierFrontier.length === 0) {
    tierFrontier = frontier;
  }

  let orderedTier: CandidateBuild[];
  if (tierFrontier.length >= 3) {
    const pMin = tierFrontier[0]!.totalPriceVnd;
    const pMax = tierFrontier[tierFrontier.length - 1]!.totalPriceVnd;
    const perfMin = tierFrontier[0]!.scores.sPerf;
    const perfMax = tierFrontier[tierFrontier.length - 1]!.scores.sPerf;

    const scored = tierFrontier.map((b) => {
      const x = pMax > pMin ? (b.totalPriceVnd - pMin) / (pMax - pMin) : 0;
      const y = perfMax > perfMin ? (b.scores.sPerf - perfMin) / (perfMax - perfMin) : 1;
      return { b, knee: y - x };
    });

    const bestKnee = Math.max(...scored.map((s) => s.knee));
    if (bestKnee > 0.08) {
      scored.sort((a, b) => {
        if (Math.abs(b.knee - a.knee) > 0.005) return b.knee - a.knee;
        return byObjective(a.b, b.b);
      });
      orderedTier = scored.map((s) => s.b);
    } else {
      // Convex / linear frontier: no diminishing returns yet, prefer the rightmost high-perf point
      orderedTier = [...tierFrontier].reverse();
    }
  } else if (tierFrontier.length === 2) {
    const [b0, b1] = tierFrontier as [CandidateBuild, CandidateBuild];
    const baseRatio = b0.scores.sPerf / Math.max(0.1, b0.totalPriceVnd / 1_000_000);
    const marginalRatio =
      (b1.scores.sPerf - b0.scores.sPerf) /
      Math.max(0.1, (b1.totalPriceVnd - b0.totalPriceVnd) / 1_000_000);
    orderedTier =
      marginalRatio >= 0.6 * baseRatio ||
      (b1.scores.sPerf - b0.scores.sPerf >= 8 && b1.totalPriceVnd <= budgetVnd * 0.85)
        ? [b1, b0]
        : [b0, b1];
  } else {
    orderedTier = [...tierFrontier].sort(byObjective);
  }

  const orderedSet = new Set(orderedTier);
  const remaining = pool.filter((b) => !orderedSet.has(b)).sort(byObjective);
  return [...orderedTier, ...remaining];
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
    if (protectedIds.has(p.id)) {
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
    // Preserve at most 1 cheapest soft-preferred item per group so broad themes (e.g. BLACK) never explode
    if (soft) {
      const preferred = group
        .filter((p) => isSoftPreferred(p, soft))
        .sort((a, b) => a.priceVnd - b.priceVnd)[0];
      if (preferred) keep(preferred);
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

  // Always retain pinned item first (never bypass limit with uncapped soft-preferred items)
  if (pinnedId) {
    const pinned = sorted.find((p) => p.id === pinnedId);
    if (pinned) add(pinned);
  }

  // Stratified representation: prioritize soft-preferred representatives per distinct feature stratum,
  // then remaining strata, strictly bounded by limit.
  if (strataKey) {
    const seenStrata = new Set<string>();
    if (soft) {
      for (const p of sorted) {
        if (out.length >= limit) break;
        if (!isSoftPreferred(p, soft)) continue;
        const k = strataKey(p);
        if (!seenStrata.has(k)) {
          seenStrata.add(k);
          add(p);
        }
      }
    }
    for (const p of sorted) {
      if (out.length >= limit) break;
      const k = strataKey(p);
      if (!seenStrata.has(k)) {
        seenStrata.add(k);
        add(p);
      }
    }
  }

  if (soft) {
    for (const p of sorted) {
      if (out.length >= limit) break;
      if (isSoftPreferred(p, soft)) add(p);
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

function isOledMonitor(m: ComponentRecord): boolean {
  return /oled/i.test(m.panelType ?? '') || /\boled\b/i.test(m.name);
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
  if (exp.preferOled && !isOledMonitor(m)) {
    return false;
  }
  if (exp.preferIps && !exp.preferOled && !(m.panelType ?? '').toUpperCase().includes('IPS')) {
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
    const isOled = isOledMonitor(m);

    if (experienceFilters?.preferOled && isOled) {
      score += 120;
    }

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

    // When the user explicitly requests OLED, do not penalize OLED monitors for exceeding targetMonitorBudgetVnd
    if (experienceFilters?.preferOled && isOled) {
      return score;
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

    // Pre-compute per-socket realistic platform lower bounds (strict & engineering-clean)
    interface SocketMeta {
      minBoardRamStrict: number;
      minBoardRamClean: number;
      minCoolerStrict: number;
      coolersSorted: ComponentRecord[];
      formFactors: Set<string>;
    }
    const socketMeta = new Map<string, SocketMeta>();
    for (const [sock, sockBoards] of boardsBySocket.entries()) {
      const sockCoolers = coolersBySocket.get(sock);
      if (!sockCoolers || sockCoolers.length === 0) continue;
      const coolersSorted = [...sockCoolers].sort((a, b) => a.priceVnd - b.priceVnd);
      const minCoolerStrict = coolersSorted[0]!.priceVnd;
      let minBoardRamStrict = Infinity;
      let minBoardRamClean = Infinity;
      const formFactors = new Set<string>();
      for (const mb of sockBoards) {
        const compatRams = mb.ramType
          ? (ramsByType.get(mb.ramType) ?? []).filter((r) => (r.ramSticks ?? 99) <= (mb.ramSlots ?? 0))
          : [];
        if (compatRams.length === 0) continue;
        const minRamPrice = Math.min(...compatRams.map((r) => r.priceVnd));
        const sum = mb.priceVnd + minRamPrice;
        if (sum < minBoardRamStrict) minBoardRamStrict = sum;
        if (getBoardVrmTier(mb) !== 'ENTRY' && sum < minBoardRamClean) {
          minBoardRamClean = sum;
        }
        if (mb.formFactor) formFactors.add(mb.formFactor);
      }
      if (!Number.isFinite(minBoardRamStrict)) continue;
      socketMeta.set(sock, {
        minBoardRamStrict,
        minBoardRamClean: Number.isFinite(minBoardRamClean) ? minBoardRamClean : minBoardRamStrict,
        minCoolerStrict,
        coolersSorted,
        formFactors,
      });
    }

    const psusSorted = [...psus].sort((a, b) => a.priceVnd - b.priceVnd);
    const casesSorted = [...cases].sort((a, b) => a.priceVnd - b.priceVnd);

    // Stage 3A: Generate & beam-rank (CPU, GPU) pairs with Realistic Lower Bounds
    interface CpuGpuPair {
      cpu: ComponentRecord;
      gpu: ComponentRecord | null;
      quickPerf: number;
      minEstTotal: number;
      cleanEstTotal: number;
    }

    const allPairs: CpuGpuPair[] = [];
    for (const cpu of cpus) {
      if (!cpu.socket) continue;
      const meta = socketMeta.get(cpu.socket);
      if (!meta) continue;
      const cpuTdp = cpu.tdpWatts ?? 0;
      const cleanBoardRam = cpuTdp >= 105 ? meta.minBoardRamClean : meta.minBoardRamStrict;
      const cleanCoolerPart =
        cpuTdp >= 105
          ? meta.coolersSorted.find((cl) => estimateCoolerTdpWatts(cl) >= cpuTdp)
          : meta.coolersSorted[0];
      const cleanCoolerPrice = cleanCoolerPart ? cleanCoolerPart.priceVnd : meta.minCoolerStrict;

      for (const gpu of gpus) {
        const reqWatts = cpuTdp + (gpu ? (gpu.tdpWatts ?? 0) : 0) + 70;
        const safeWatts = Math.ceil(reqWatts * 1.25);

        let minPsuStrict = Infinity;
        let minPsuClean = Infinity;
        for (const p of psusSorted) {
          if (p.psuWattage !== null && p.psuWattage < reqWatts) continue;
          if (p.eps8PinCount !== null && p.eps8PinCount < 1) continue;
          if (!useIgpuMode && gpu) {
            if (gpu.has12vhpwr && p.has12vhpwr !== null && p.pcie8PinCount !== null) {
              if (!p.has12vhpwr && p.pcie8PinCount < 2) continue;
            } else if (
              gpu.has12vhpwr === false &&
              gpu.pcie8PinCount !== null &&
              p.pcie8PinCount !== null &&
              p.pcie8PinCount < gpu.pcie8PinCount
            ) {
              continue;
            }
          }
          if (minPsuStrict === Infinity) minPsuStrict = p.priceVnd;
          if (p.psuWattage === null || p.psuWattage >= safeWatts) {
            minPsuClean = p.priceVnd;
            break;
          }
        }
        if (!Number.isFinite(minPsuStrict)) continue;
        if (!Number.isFinite(minPsuClean)) minPsuClean = minPsuStrict;

        let minCaseStrict = Infinity;
        for (const c of casesSorted) {
          if (
            meta.formFactors.size > 0 &&
            !c.supportedFormFactors.some((ff) => meta.formFactors.has(ff))
          ) {
            continue;
          }
          if (
            gpu !== null &&
            gpu.gpuLengthMm !== null &&
            c.maxGpuLengthMm !== null &&
            gpu.gpuLengthMm > c.maxGpuLengthMm
          ) {
            continue;
          }
          minCaseStrict = c.priceVnd;
          break;
        }
        if (!Number.isFinite(minCaseStrict)) continue;

        const baseFixed =
          cpu.priceVnd +
          (gpu ? gpu.priceVnd : 0) +
          minCaseStrict +
          minSsdPrice +
          addonsPriceVnd +
          peripheralsTotalPriceVnd;
        const minEstTotal =
          baseFixed + meta.minBoardRamStrict + meta.minCoolerStrict + minPsuStrict;
        const cleanEstTotal = baseFixed + cleanBoardRam + cleanCoolerPrice + minPsuClean;
        const quickPerf = estimateQuickPerf(cpu, gpu, workload.id, useIgpuMode);
        allPairs.push({ cpu, gpu, quickPerf, minEstTotal, cleanEstTotal });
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

    // Keep top beam pairs within realistic clean budget + always keep cheapest feasible pairs for exact BUDGET_EXCEEDED reporting
    const withinBudgetPairs = budgetVnd
      ? allPairs.filter((p) => p.minEstTotal <= budgetVnd)
      : allPairs;
    const cleanWithinPairs = budgetVnd
      ? withinBudgetPairs.filter((p) => p.cleanEstTotal <= budgetVnd)
      : withinBudgetPairs;

    const pruneByBudget = Boolean(budgetVnd && withinBudgetPairs.length > 0);
    const budgetCap = pruneByBudget ? (budgetVnd ?? Infinity) : Infinity;
    const isOverBudgetSearch = Boolean(budgetVnd && !pruneByBudget);
    let selectedPairs: CpuGpuPair[];
    if (isOverBudgetSearch) {
      selectedPairs = [...allPairs].sort((a, b) => a.minEstTotal - b.minEstTotal).slice(0, 8);
    } else {
      const pairPool = cleanWithinPairs.length > 0 ? cleanWithinPairs : withinBudgetPairs;
      const topPerfPairs = [...pairPool].sort((a, b) => {
        if (Math.abs(b.quickPerf - a.quickPerf) > 0.5) return b.quickPerf - a.quickPerf;
        return a.cleanEstTotal - b.cleanEstTotal;
      });
      selectedPairs = topPerfPairs.slice(0, MAX_CPU_GPU_PAIRS);
      if (selectedPairs.length < MAX_CPU_GPU_PAIRS && pairPool !== withinBudgetPairs) {
        const extra = [...withinBudgetPairs]
          .filter((p) => !selectedPairs.includes(p))
          .sort((a, b) => {
            if (Math.abs(b.quickPerf - a.quickPerf) > 0.5) return b.quickPerf - a.quickPerf;
            return a.minEstTotal - b.minEstTotal;
          });
        for (const p of extra) {
          if (selectedPairs.length >= MAX_CPU_GPU_PAIRS) break;
          selectedPairs.push(p);
        }
      }
      if (objectivePolicy === 'BEST_VALUE') {
        const valueSorted = [...pairPool]
          .filter((p) => !selectedPairs.includes(p))
          .sort((a, b) => {
            const ratioA = a.quickPerf / Math.max(1, a.cleanEstTotal / 1_000_000);
            const ratioB = b.quickPerf / Math.max(1, b.cleanEstTotal / 1_000_000);
            if (Math.abs(ratioB - ratioA) > 0.05) return ratioB - ratioA;
            if (Math.abs(b.quickPerf - a.quickPerf) > 0.5) return b.quickPerf - a.quickPerf;
            return a.cleanEstTotal - b.cleanEstTotal;
          });
        const seenGpus = new Set<string>();
        const valueExtra: CpuGpuPair[] = [];
        for (const p of valueSorted) {
          if (valueExtra.length >= 10) break;
          const gpuKey = p.gpu?.id ?? 'IGPU';
          if (seenGpus.has(gpuKey)) continue;
          seenGpus.add(gpuKey);
          valueExtra.push(p);
        }
        if (valueExtra.length < 8) {
          for (const p of valueSorted) {
            if (valueExtra.length >= 8) break;
            if (!valueExtra.includes(p)) valueExtra.push(p);
          }
        }
        selectedPairs.push(...valueExtra);
      }
    }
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

    // Cap scoring target budget at the catalog's realistic achievable ceiling so budgets above ceiling
    // (e.g. 75M vs 100M) evaluate identically without distorting utilization scores.
    const maxOf = (arr: ComponentRecord[]) =>
      arr.reduce((m, x) => (x.priceVnd > m ? x.priceVnd : m), 0);
    const maxPairPrice = selectedPairs.reduce((m, p) => {
      const pr = p.cpu.priceVnd + (p.gpu ? p.gpu.priceVnd : 0);
      return pr > m ? pr : m;
    }, 0);
    const maxBoardPrice = Math.max(0, ...Array.from(boardsBySocket.values(), maxOf));
    const maxRamPrice = Math.max(0, ...Array.from(ramsByType.values(), maxOf));
    const maxCoolerPrice = Math.max(0, ...Array.from(coolersBySocket.values(), maxOf));
    const maxAchievableCeiling =
      maxPairPrice +
      maxBoardPrice +
      maxRamPrice +
      maxCoolerPrice +
      maxOf(caseChoices) +
      maxOf(psuChoices) +
      maxOf(ssdChoices) +
      peripheralsTotalPriceVnd;
    const scoringTargetBudget = budgetVnd
      ? Math.min(budgetVnd, Math.max(1_000_000, maxAchievableCeiling))
      : undefined;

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
        // Post-compatibility smart cap (<= 4): preserve pinned, cheapest, best upgradeability, and at most 1 soft-preferred
        const compatCases: ComponentRecord[] = [];
        const addCase = (c: ComponentRecord | undefined) => {
          if (c && !compatCases.some((x) => x.id === c.id)) compatCases.push(c);
        };
        if (pinnedSlots?.CASE) {
          addCase(compatCasesAll.find((c) => c.id === pinnedSlots.CASE));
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
        if (softPreferences) {
          addCase(compatCasesAll.find((c) => isSoftPreferred(c, softPreferences)));
        }
        for (const c of compatCasesAll) {
          if (compatCases.length >= 3) break;
          addCase(c);
        }
        const cappedCases = compatCases.slice(0, 4).sort((a, b) => a.priceVnd - b.priceVnd);
        const minCasePriceLocal = cappedCases[0]!.priceVnd;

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

          for (const casePart of cappedCases) {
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
            // Post-compatibility smart cap (<= 4): preserve pinned, adequate TDP, cheapest, quietest, and at most 1 soft-preferred
            const compatCoolers: ComponentRecord[] = [];
            const addCooler = (cl: ComponentRecord | undefined) => {
              if (cl && !compatCoolers.some((x) => x.id === cl.id)) compatCoolers.push(cl);
            };
            if (pinnedSlots?.COOLER) {
              addCooler(compatCoolersAll.find((cl) => cl.id === pinnedSlots.COOLER));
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
            if (softPreferences) {
              const prefCooler =
                (cpu.tdpWatts ?? 0) >= 105
                  ? compatCoolersAll.find(
                      (cl) =>
                        isSoftPreferred(cl, softPreferences) &&
                        estimateCoolerTdpWatts(cl) >= (cpu.tdpWatts ?? 105),
                    ) ?? compatCoolersAll.find((cl) => isSoftPreferred(cl, softPreferences))
                  : compatCoolersAll.find((cl) => isSoftPreferred(cl, softPreferences));
              addCooler(prefCooler);
            }
            for (const cl of compatCoolersAll) {
              if (compatCoolers.length >= 3) break;
              addCooler(cl);
            }
            const cappedCoolers = compatCoolers.slice(0, 4).sort((a, b) => a.priceVnd - b.priceVnd);

            const caseBase = ramBase + casePart.priceVnd;
            if (
              effectiveCap < Infinity &&
              caseBase + cappedCoolers[0]!.priceVnd + minCompatPsuPrice + minSsdChoicePrice > effectiveCap
            ) {
              continue;
            }

            for (const cooler of cappedCoolers) {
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
                    targetBudgetVnd: scoringTargetBudget,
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
    pinnedPeripheralIds?: string[];
    softPreferences?: SoftPreferences;
    experienceFilters?: ExperienceFilterSpecs;
  }): CandidateBuild {
    const {
      activeComponents,
      workload,
      budgetVnd,
      objectivePolicy,
      pinnedSlots,
      pinnedPeripheralIds,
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

    // 1. Upgrade Monitor (if included & not pinned via pinnedSlots or pinnedPeripheralIds)
    const curMonitor = current.peripherals.find((p) => p.category === 'MONITOR');
    const monitorIsPinned =
      Boolean(pinnedSlots?.MONITOR) ||
      Boolean(curMonitor && pinnedPeripheralIds?.includes(curMonitor.id));
    if (curMonitor && !monitorIsPinned && surplus >= 1_500_000) {
      const betterMonitors = rankMonitorsForWorkload(
        activeComponents.filter((c) => {
          if (
            c.category !== 'MONITOR' ||
            c.id === curMonitor.id ||
            c.priceVnd <= curMonitor.priceVnd ||
            c.priceVnd - curMonitor.priceVnd > surplus
          ) {
            return false;
          }
          if (
            (experienceFilters?.preferOled || experienceFilters?.preferIps) &&
            !matchesMonitorExperience(c, experienceFilters)
          ) {
            return false;
          }
          return true;
        }),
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
          note: `Đã tự tận dụng ngân sách dư để nâng sẵn màn hình lên ${bestMon.name} (+${(bestMon.priceVnd - curMonitor.priceVnd).toLocaleString('vi-VN')}\u00A0₫).`,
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
          note: `Đã tự nâng sẵn SSD lên ${ssdUpgrades[0].name} (+${delta.toLocaleString('vi-VN')}\u00A0₫) để thêm không gian lưu trữ.`,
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
          note: `Đã tự nâng sẵn RAM lên ${ramUpgrades[0].name} (+${delta.toLocaleString('vi-VN')}\u00A0₫) cho đa nhiệm mượt hơn.`,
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
            note: `Đã tự nâng sẵn nguồn lên ${psuUpgrades[0].name} (${psuUpgrades[0].psuEfficiency}) (+${delta.toLocaleString('vi-VN')}\u00A0₫) để máy bền và tiết kiệm điện hơn.`,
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
    objectivePolicy: ObjectivePolicy;
    softPreferences?: SoftPreferences;
  }): SurplusAdvice | null {
    const { build, budgetVnd, workload, activeComponents, objectivePolicy, softPreferences } = params;
    const surplusVnd = budgetVnd - build.totalPriceVnd;
    if (surplusVnd <= 0) return null;
    const surplusRatioPct = Math.round((surplusVnd / Math.max(1, budgetVnd)) * 100);
    if (surplusVnd < 3_000_000 && surplusRatioPct < 12) return null;

    const caps = getDiminishingReturnsCaps(workload.id);
    const inStock = activeComponents.filter((c) => c.isActive && c.stockQuantity > 0 && c.priceVnd > 0);
    const baseMetrics = build.scores.metrics;
    const basePerf = build.scores.sPerf;
    const baseQuiet = build.scores.sQuiet;
    const baseNoiseDb = baseMetrics?.noiseDb ?? 38;

    const basePinned: Partial<Record<ComponentCategory, string>> = {
      CPU: build.slots.cpu.id,
      MAINBOARD: build.slots.mainboard.id,
      RAM: build.slots.ram.id,
      ...(build.slots.gpu ? { GPU: build.slots.gpu.id } : {}),
      PSU: build.slots.psu.id,
      CASE: build.slots.casePart.id,
      COOLER: build.slots.cooler.id,
      SSD: build.slots.ssd.id,
    };
    const baseIncludeAddons: ExpansionComponentCategory[] = [];
    for (const a of build.addons) {
      if (!basePinned[a.component.category]) {
        basePinned[a.component.category] = a.component.id;
      }
      if (!baseIncludeAddons.includes(a.component.category as ExpansionComponentCategory)) {
        baseIncludeAddons.push(a.component.category as ExpansionComponentCategory);
      }
    }
    const baseIncludePeripherals: PeripheralComponentCategory[] = [];
    for (const p of build.peripherals) {
      if (!basePinned[p.category]) {
        basePinned[p.category] = p.id;
      }
      if (!baseIncludePeripherals.includes(p.category as PeripheralComponentCategory)) {
        baseIncludePeripherals.push(p.category as PeripheralComponentCategory);
      }
    }

    const evalMove = (
      nextSlots: CandidateBuild['slots'],
      nextAddons: BuildAddonInput[],
      nextPeriphs: ComponentRecord[],
    ) => {
      const coreTotal =
        nextSlots.cpu.priceVnd +
        nextSlots.mainboard.priceVnd +
        nextSlots.ram.priceVnd +
        (nextSlots.gpu ? nextSlots.gpu.priceVnd : 0) +
        nextSlots.psu.priceVnd +
        nextSlots.casePart.priceVnd +
        nextSlots.cooler.priceVnd +
        nextSlots.ssd.priceVnd;
      const addonsTotal = nextAddons.reduce(
        (s, a) => s + a.component.priceVnd * Math.max(1, a.quantity),
        0,
      );
      const periphsTotal = nextPeriphs.reduce((s, p) => s + p.priceVnd, 0);
      const nextTotal = coreTotal + addonsTotal + periphsTotal;
      const deltaVnd = nextTotal - build.totalPriceVnd;
      if (deltaVnd <= 0 || deltaVnd > surplusVnd) return null;

      const compat = this.compatibility.evaluate({
        ...nextSlots,
        useIgpu: build.useIgpu,
        addons: nextAddons,
        peripherals: nextPeriphs,
      });
      if (
        !compat.isCompatible ||
        compat.verificationStatus !== 'VERIFIED' ||
        compat.warnings.some((w) => ENGINEERING_WARN_CODES.has(w.code))
      ) {
        return null;
      }

      const scores = this.scoring.score({
        ...nextSlots,
        useIgpu: build.useIgpu,
        addons: nextAddons,
        peripherals: nextPeriphs,
        workload,
        softPreferences,
        targetBudgetVnd: budgetVnd,
      });
      if ((scores.sBalance ?? scores.sFit) < 78) return null;

      const nextMetrics = scores.metrics;
      return {
        deltaVnd,
        scores,
        deltaPerf: scores.sPerf - basePerf,
        deltaFps1080: (nextMetrics?.fps1080p ?? 0) - (baseMetrics?.fps1080p ?? 0),
        deltaFps2k: (nextMetrics?.fps2k ?? 0) - (baseMetrics?.fps2k ?? 0),
        deltaRender: (nextMetrics?.render4kScore ?? 0) - (baseMetrics?.render4kScore ?? 0),
        deltaQuiet: scores.sQuiet - baseQuiet,
        deltaNoiseDb: (nextMetrics?.noiseDb ?? baseNoiseDb) - baseNoiseDb,
        deltaUpgrade: scores.sUpgrade - build.scores.sUpgrade,
      };
    };

    const formatPerfTag = (ev: NonNullable<ReturnType<typeof evalMove>>): string | undefined => {
      if (workload.id === 'gaming_2k_aaa' && ev.deltaFps2k >= 1) {
        return `+${Math.round(ev.deltaFps2k)} FPS 2K`;
      }
      if (workload.id === 'gaming_1080p' && ev.deltaFps1080 >= 1) {
        return `+${Math.round(ev.deltaFps1080)} FPS`;
      }
      if (ev.deltaRender >= 1) {
        return `+${Math.round(ev.deltaRender)} điểm`;
      }
      if (ev.deltaPerf >= 1) {
        return `+${ev.deltaPerf.toFixed(1).replace('.0', '')} điểm`;
      }
      return undefined;
    };

    interface ScoredUpgrade {
      bucket: 'PERF_CORE' | 'PLATFORM_STORAGE' | 'PERIPHERAL_ADDON';
      score: number;
      suggestion: SurplusUpgradeSuggestion;
    }
    const candidates: ScoredUpgrade[] = [];
    const pushCandidate = (
      bucket: ScoredUpgrade['bucket'],
      utility: number,
      suggestion: SurplusUpgradeSuggestion,
    ) => {
      const score = utility / Math.max(0.5, suggestion.estimatedDeltaVnd / 1_000_000);
      candidates.push({ bucket, score, suggestion });
    };

    // --- Group A: Core Single-Slot Counterfactual Upgrades (+ GPU+PSU pair when needed) ---
    // A1. GPU (if discrete GPU mode)
    if (!build.useIgpu && build.slots.gpu) {
      const curGpu = build.slots.gpu;
      let bestGpuMove: { gpu: ComponentRecord; psu?: ComponentRecord; ev: NonNullable<ReturnType<typeof evalMove>> } | null = null;
      const psuPool = inStock
        .filter((c) => c.category === 'PSU' && c.id !== build.slots.psu.id && c.priceVnd > build.slots.psu.priceVnd)
        .sort((a, b) => a.priceVnd - b.priceVnd);

      for (const gpu of inStock.filter(
        (c) =>
          c.category === 'GPU' &&
          c.id !== curGpu.id &&
          c.priceVnd > curGpu.priceVnd &&
          c.priceVnd - curGpu.priceVnd <= surplusVnd,
      )) {
        const directEv = evalMove({ ...build.slots, gpu }, build.addons, build.peripherals);
        if (directEv && directEv.deltaPerf >= 1.5) {
          if (!bestGpuMove || directEv.deltaPerf / Math.max(0.5, directEv.deltaVnd / 1e6) > bestGpuMove.ev.deltaPerf / Math.max(0.5, bestGpuMove.ev.deltaVnd / 1e6)) {
            bestGpuMove = { gpu, ev: directEv };
          }
          continue;
        }
        // Try pairing with cheapest compatible PSU upgrade within surplusVnd
        const remainingForPsu = surplusVnd - (gpu.priceVnd - curGpu.priceVnd);
        if (remainingForPsu <= 0) continue;
        for (const psu of psuPool) {
          if (psu.priceVnd - build.slots.psu.priceVnd > remainingForPsu) break;
          const pairEv = evalMove({ ...build.slots, gpu, psu }, build.addons, build.peripherals);
          if (pairEv && pairEv.deltaPerf >= 1.5) {
            if (!bestGpuMove || pairEv.deltaPerf / Math.max(0.5, pairEv.deltaVnd / 1e6) > bestGpuMove.ev.deltaPerf / Math.max(0.5, bestGpuMove.ev.deltaVnd / 1e6)) {
              bestGpuMove = { gpu, psu, ev: pairEv };
            }
            break;
          }
        }
      }
      if (bestGpuMove) {
        const label = bestGpuMove.psu
          ? `Nâng GPU lên ${bestGpuMove.gpu.name} + nguồn ${bestGpuMove.psu.name}`
          : `Nâng GPU lên ${bestGpuMove.gpu.name}`;
        pushCandidate('PERF_CORE', 14 + bestGpuMove.ev.deltaPerf * 2.2, {
          id: 'UPGRADE_GPU',
          label,
          estimatedDeltaVnd: bestGpuMove.ev.deltaVnd,
          benefitTag: formatPerfTag(bestGpuMove.ev),
          action: {
            clearPinnedSlots: true,
            pinnedSlots: {
              ...basePinned,
              GPU: bestGpuMove.gpu.id,
              ...(bestGpuMove.psu ? { PSU: bestGpuMove.psu.id } : {}),
            },
            ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
            ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
          },
        });
      }
    }

    // A2. CPU (same socket; require iGPU when in iGPU mode)
    const curCpu = build.slots.cpu;
    let bestCpuMove: { cpu: ComponentRecord; ev: NonNullable<ReturnType<typeof evalMove>> } | null = null;
    for (const cpu of inStock.filter(
      (c) =>
        c.category === 'CPU' &&
        c.id !== curCpu.id &&
        c.socket === curCpu.socket &&
        (!build.useIgpu || c.hasIntegratedGpu) &&
        c.priceVnd > curCpu.priceVnd &&
        c.priceVnd - curCpu.priceVnd <= surplusVnd,
    )) {
      const ev = evalMove({ ...build.slots, cpu }, build.addons, build.peripherals);
      if (ev && ev.deltaPerf >= 1.5) {
        if (!bestCpuMove || ev.deltaPerf > bestCpuMove.ev.deltaPerf) {
          bestCpuMove = { cpu, ev };
        }
      }
    }
    if (bestCpuMove) {
      pushCandidate('PERF_CORE', 11 + bestCpuMove.ev.deltaPerf * 2.0, {
        id: 'UPGRADE_CPU',
        label: `Nâng CPU lên ${bestCpuMove.cpu.name}`,
        estimatedDeltaVnd: bestCpuMove.ev.deltaVnd,
        benefitTag: formatPerfTag(bestCpuMove.ev),
        action: {
          clearPinnedSlots: true,
          pinnedSlots: { ...basePinned, CPU: bestCpuMove.cpu.id },
          ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
          ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
        },
      });
    }

    // A3. SSD upgrade within diminishing-returns cap
    const curSsdCap = build.slots.ssd.ssdCapacityGb ?? 0;
    if (curSsdCap < caps.maxSsdGb) {
      const ssdUpgrades = inStock
        .filter(
          (c) =>
            c.category === 'SSD' &&
            c.id !== build.slots.ssd.id &&
            (c.ssdCapacityGb ?? 0) > curSsdCap &&
            (c.ssdCapacityGb ?? 0) <= caps.maxSsdGb &&
            c.priceVnd > build.slots.ssd.priceVnd &&
            c.priceVnd - build.slots.ssd.priceVnd <= surplusVnd,
        )
        .sort((a, b) => (b.ssdCapacityGb ?? 0) - (a.ssdCapacityGb ?? 0) || a.priceVnd - b.priceVnd);
      for (const ssd of ssdUpgrades) {
        const ev = evalMove({ ...build.slots, ssd }, build.addons, build.peripherals);
        if (ev) {
          const cap = ssd.ssdCapacityGb ?? 0;
          pushCandidate('PLATFORM_STORAGE', 14 + (cap - curSsdCap) / 250, {
            id: 'UPGRADE_SSD',
            label: `Nâng SSD lên ${ssd.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: cap >= 1000 ? `${cap / 1000}TB NVMe` : `${cap}GB NVMe`,
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, SSD: ssd.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    // A4. RAM upgrade within diminishing-returns cap
    const curRamCap = build.slots.ram.ramCapacityGb ?? 0;
    if (curRamCap < caps.maxRamGb) {
      const ramUpgrades = inStock
        .filter(
          (c) =>
            c.category === 'RAM' &&
            c.id !== build.slots.ram.id &&
            c.ramType === build.slots.mainboard.ramType &&
            (c.ramSticks ?? 99) <= (build.slots.mainboard.ramSlots ?? 0) &&
            (c.ramCapacityGb ?? 0) > curRamCap &&
            (c.ramCapacityGb ?? 0) <= caps.maxRamGb &&
            c.priceVnd > build.slots.ram.priceVnd &&
            c.priceVnd - build.slots.ram.priceVnd <= surplusVnd,
        )
        .sort((a, b) => (b.ramCapacityGb ?? 0) - (a.ramCapacityGb ?? 0) || a.priceVnd - b.priceVnd);
      for (const ram of ramUpgrades) {
        const ev = evalMove({ ...build.slots, ram }, build.addons, build.peripherals);
        if (ev) {
          pushCandidate('PLATFORM_STORAGE', 15 + (ram.ramCapacityGb ?? curRamCap) - curRamCap, {
            id: 'UPGRADE_RAM',
            label: `Nâng RAM lên ${ram.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: `${ram.ramCapacityGb ?? ''}GB`,
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, RAM: ram.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    // A5. PSU Gold/Platinum upgrade
    if (!/gold|platinum/i.test(build.slots.psu.psuEfficiency ?? '')) {
      const psuUpgrades = inStock
        .filter(
          (c) =>
            c.category === 'PSU' &&
            c.id !== build.slots.psu.id &&
            /gold|platinum/i.test(c.psuEfficiency ?? '') &&
            (c.psuWattage ?? 0) >= (build.slots.psu.psuWattage ?? 0) &&
            c.priceVnd > build.slots.psu.priceVnd &&
            c.priceVnd - build.slots.psu.priceVnd <= surplusVnd,
        )
        .sort((a, b) => a.priceVnd - b.priceVnd);
      for (const psu of psuUpgrades) {
        const ev = evalMove({ ...build.slots, psu }, build.addons, build.peripherals);
        if (ev) {
          pushCandidate('PLATFORM_STORAGE', 10 + Math.max(0, ev.deltaUpgrade * 0.2), {
            id: 'UPGRADE_PSU',
            label: `Nâng nguồn lên ${psu.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: `80+ ${psu.psuEfficiency}`,
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, PSU: psu.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    // A6. Cooler quieter / stronger upgrade
    const curCooler = build.slots.cooler;
    if (baseNoiseDb >= 38 || curCooler.coolerType === 'SINGLE_TOWER') {
      const coolerUpgrades = inStock
        .filter(
          (c) =>
            c.category === 'COOLER' &&
            c.id !== curCooler.id &&
            (c.coolerType === 'DUAL_TOWER' || c.coolerType === 'AIO') &&
            c.supportedSockets.includes(build.slots.cpu.socket ?? '') &&
            c.priceVnd > curCooler.priceVnd &&
            c.priceVnd - curCooler.priceVnd <= surplusVnd,
        )
        .sort((a, b) => a.priceVnd - b.priceVnd);
      for (const cooler of coolerUpgrades) {
        const ev = evalMove({ ...build.slots, cooler }, build.addons, build.peripherals);
        if (ev && (ev.deltaQuiet > 0 || ev.deltaNoiseDb <= -2)) {
          const roundedDb = Math.round(ev.deltaNoiseDb);
          pushCandidate('PLATFORM_STORAGE', 9 + Math.max(0, ev.deltaQuiet * 0.3), {
            id: 'UPGRADE_COOLER',
            label: `Nâng tản nhiệt lên ${cooler.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: roundedDb <= -1 ? `${roundedDb} dB` : 'Mát & êm hơn',
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, COOLER: cooler.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    // A7. Mainboard VRM / Wi-Fi upgrade
    const curMb = build.slots.mainboard;
    if (getBoardVrmTier(curMb) === 'ENTRY' || !curMb.hasIntegratedWifi) {
      const mbUpgrades = inStock
        .filter((c) => {
          if (c.category !== 'MAINBOARD' || c.id === curMb.id) return false;
          if (c.socket !== curMb.socket || c.ramType !== curMb.ramType) return false;
          if (c.priceVnd <= curMb.priceVnd || c.priceVnd - curMb.priceVnd > surplusVnd) return false;
          const betterVrm = getBoardVrmTier(curMb) === 'ENTRY' && getBoardVrmTier(c) !== 'ENTRY';
          const addsWifi = !curMb.hasIntegratedWifi && Boolean(c.hasIntegratedWifi);
          return betterVrm || addsWifi;
        })
        .sort((a, b) => a.priceVnd - b.priceVnd);
      for (const mainboard of mbUpgrades) {
        const ev = evalMove({ ...build.slots, mainboard }, build.addons, build.peripherals);
        if (ev) {
          const addsWifi = !curMb.hasIntegratedWifi && Boolean(mainboard.hasIntegratedWifi);
          pushCandidate('PLATFORM_STORAGE', addsWifi ? 14 : 11, {
            id: 'UPGRADE_MAINBOARD',
            label: `Nâng Mainboard lên ${mainboard.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: addsWifi ? 'Có Wi-Fi' : 'VRM bền hơn',
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, MAINBOARD: mainboard.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    // --- Group B: Workload-Matched Peripheral Appends ---
    const hasMonitor = build.peripherals.some((p) => p.category === 'MONITOR');
    if (!hasMonitor) {
      const is2kOrHigher = (m: ComponentRecord) =>
        /2k|4k|1440|2160|qhd|uhd/i.test(`${m.resolution ?? ''} ${m.name}`);
      const eligibleMonitors = inStock.filter((m) => {
        if (m.category !== 'MONITOR' || m.priceVnd > surplusVnd) return false;
        if (workload.id === 'gaming_2k_aaa') {
          return is2kOrHigher(m) && (m.refreshRateHz ?? 0) >= 144;
        }
        if (
          workload.id === 'graphic_design_2d' ||
          workload.id === 'video_editing_4k' ||
          workload.id === '3d_render_ai'
        ) {
          return (m.srgbCoverage ?? 0) >= 99 || is2kOrHigher(m);
        }
        if (workload.id === 'gaming_1080p') {
          return (m.refreshRateHz ?? 0) >= 144;
        }
        return true;
      });
      const wp = getWorkloadProfile(workload.id);
      const rankedMons = rankMonitorsForWorkload(
        eligibleMonitors,
        workload,
        Math.min(surplusVnd, wp.monitorCapVnd),
      );
      for (const mon of rankedMons) {
        const nextPeriphs = [...build.peripherals, mon];
        const ev = evalMove(build.slots, build.addons, nextPeriphs);
        if (ev) {
          const specTag = [mon.resolution, mon.refreshRateHz ? `${mon.refreshRateHz}Hz` : '']
            .filter(Boolean)
            .join(' ');
          pushCandidate('PERIPHERAL_ADDON', 24, {
            id: 'ADD_MONITOR',
            label: `Thêm màn hình ${mon.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: specTag || undefined,
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, MONITOR: mon.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              includePeripherals: [...baseIncludePeripherals, 'MONITOR'],
            },
          });
          break;
        }
      }
    }

    const periphLabels: Array<{ cat: PeripheralComponentCategory; id: string; prefix: string; util: number }> = [
      { cat: 'KEYBOARD', id: 'ADD_KEYBOARD', prefix: 'Thêm bàn phím', util: 7 },
      { cat: 'MOUSE', id: 'ADD_MOUSE', prefix: 'Thêm chuột', util: 6 },
      { cat: 'AUDIO', id: 'ADD_AUDIO', prefix: 'Thêm tai nghe', util: 5 },
    ];
    for (const meta of periphLabels) {
      if (build.peripherals.some((p) => p.category === meta.cat)) continue;
      const pool = inStock
        .filter((c) => c.category === meta.cat && c.priceVnd <= surplusVnd)
        .sort((a, b) => a.priceVnd - b.priceVnd);
      for (const part of pool) {
        const ev = evalMove(build.slots, build.addons, [...build.peripherals, part]);
        if (ev) {
          pushCandidate('PERIPHERAL_ADDON', meta.util, {
            id: meta.id,
            label: `${meta.prefix} ${part.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, [meta.cat]: part.id },
              ...(baseIncludeAddons.length > 0 ? { includeAddons: baseIncludeAddons } : {}),
              includePeripherals: [...baseIncludePeripherals, meta.cat],
            },
          });
          break;
        }
      }
    }

    // --- Group C: Compatible Expansion Addons ---
    if (!build.addons.some((a) => a.component.category === 'HDD')) {
      const hddPool = inStock
        .filter((c) => c.category === 'HDD' && (c.ssdCapacityGb ?? c.hddCapacityGb ?? 1000) >= 1000 && c.priceVnd <= surplusVnd)
        .sort((a, b) => a.priceVnd - b.priceVnd);
      for (const hdd of hddPool) {
        const ev = evalMove(build.slots, [...build.addons, { component: hdd, quantity: 1 }], build.peripherals);
        if (ev) {
          pushCandidate('PERIPHERAL_ADDON', 8, {
            id: 'ADD_HDD',
            label: `Thêm ổ lưu trữ ${hdd.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, HDD: hdd.id },
              includeAddons: [...baseIncludeAddons, 'HDD'],
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    if (
      !build.slots.mainboard.hasIntegratedWifi &&
      !build.addons.some((a) => a.component.category === 'EXPANSION_CARD')
    ) {
      const wifiCards = inStock
        .filter(
          (c) =>
            c.category === 'EXPANSION_CARD' &&
            c.priceVnd <= surplusVnd &&
            /wi-?fi|wireless|ax2\d0|tx3000|tx55/i.test(c.name),
        )
        .sort((a, b) => a.priceVnd - b.priceVnd);
      for (const card of wifiCards) {
        const ev = evalMove(build.slots, [...build.addons, { component: card, quantity: 1 }], build.peripherals);
        if (ev) {
          pushCandidate('PERIPHERAL_ADDON', 11, {
            id: 'ADD_WIFI',
            label: `Thêm card Wi-Fi ${card.name}`,
            estimatedDeltaVnd: ev.deltaVnd,
            benefitTag: 'Kết nối không dây',
            action: {
              clearPinnedSlots: true,
              pinnedSlots: { ...basePinned, EXPANSION_CARD: card.id },
              includeAddons: [...baseIncludeAddons, 'EXPANSION_CARD'],
              ...(baseIncludePeripherals.length > 0 ? { includePeripherals: baseIncludePeripherals } : {}),
            },
          });
          break;
        }
      }
    }

    // --- Rank & Pick Top 3 Diverse Recommendations (max 1 per bucket) ---
    const bestByBucket = new Map<ScoredUpgrade['bucket'], ScoredUpgrade>();
    for (const cand of candidates) {
      const prev = bestByBucket.get(cand.bucket);
      if (!prev || cand.score > prev.score) {
        bestByBucket.set(cand.bucket, cand);
      }
    }
    const recommendedUpgrades = [...bestByBucket.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((c) => c.suggestion);

    const totalM = (build.totalPriceVnd / 1_000_000).toFixed(1).replace('.0', '');
    const savedM = (surplusVnd / 1_000_000).toFixed(1).replace('.0', '');
    const message =
      objectivePolicy === 'BEST_VALUE' && recommendedUpgrades.length > 0
        ? `Cấu hình ${totalM} triệu tối ưu hiệu năng/giá cho nhu cầu "${workload.name}" — tiết kiệm được ${savedM} triệu (${surplusRatioPct}% ngân sách). Bạn có thể giữ khoản dư này hoặc chọn nâng cấp nhanh bên dưới:`
        : `Cấu hình ${totalM} triệu đã đạt mức tối ưu hợp lý cho nhu cầu "${workload.name}" từ kho hiện tại — bạn tiết kiệm được ${savedM} triệu (${surplusRatioPct}% ngân sách). Không cần chi thêm vào phần cứng dư thừa.`;

    return {
      surplusVnd,
      surplusRatioPct,
      message,
      recommendedUpgrades,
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
      title: `Nâng ngân sách thêm ${deficitVnd.toLocaleString('vi-VN')}\u00A0₫`,
      description: `Giữ nguyên cấu hình đạt chuẩn tối thiểu cho nhu cầu đã chọn ở mức ${minFeasiblePriceVnd.toLocaleString('vi-VN')}\u00A0₫.`,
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
        `Ngân sách hiện tại thấp hơn cấu hình đạt chuẩn tối thiểu. Cần bổ sung thêm ${deficitVnd.toLocaleString('vi-VN')}\u00A0₫.`,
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
      withinBudget = rankByParetoKnee(withinBudget, budgetVnd, workload);
    } else {
      // Stage 4 & 5: Rank & select topK (default 1 optimal build per spec)
      withinBudget.sort((a, b) => {
        const diff =
          getObjectiveScore(b, objectivePolicy, workload) -
          getObjectiveScore(a, objectivePolicy, workload);
        if (Math.abs(diff) > 0.01) return diff;
        return a.totalPriceVnd - b.totalPriceVnd;
      });
    }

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
        pinnedPeripheralIds,
        softPreferences,
        experienceFilters,
      });
      const surplusAdvice = this.buildSurplusAdvice({
        build: upgraded,
        budgetVnd,
        workload,
        activeComponents,
        objectivePolicy,
        softPreferences,
      });
      let advisoryNotes = upgraded.advisoryNotes ? [...upgraded.advisoryNotes] : [];
      if (experienceFilters?.preferOled) {
        const chosenMonitor = upgraded.peripherals.find((p) => p.category === 'MONITOR');
        if (chosenMonitor && !isOledMonitor(chosenMonitor)) {
          const cheapestOled = activeComponents
            .filter((c) => c.category === 'MONITOR' && isOledMonitor(c))
            .sort((a, b) => a.priceVnd - b.priceVnd)[0];
          const budgetMil = (budgetVnd / 1_000_000).toFixed(1).replace('.0', '');
          advisoryNotes.push(
            cheapestOled
              ? `Màn hình OLED thấp nhất trong kho hiện là ${cheapestOled.name} (${cheapestOled.priceVnd.toLocaleString('vi-VN')} ₫), chưa đủ ngân sách ghép cùng thùng PC trong tầm ${budgetMil} triệu — hệ thống tạm chọn màn hình tốt nhất vừa tầm giá.`
              : 'Kho hiện chưa có màn hình tấm nền OLED còn hàng — hệ thống tạm chọn màn hình tốt nhất phù hợp nhu cầu.',
          );
        }
      }
      return {
        ...upgraded,
        ...(advisoryNotes.length > 0 ? { advisoryNotes } : {}),
        ...(surplusAdvice ? { surplusAdvice } : {}),
      };
    });
  }
}
