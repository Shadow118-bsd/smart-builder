import { AppError, UnprocessableAppError } from '../../../shared/errors/app-error.js';
import type {
  ComponentCategory,
  ComponentRecord,
  CoreComponentCategory,
  PeripheralComponentCategory,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import { CompatibilityEngine, type BuildAddonInput } from '../../compatibility/index.js';
import { ScoringEngine, type ObjectivePolicy, type SoftPreferences } from '../../scoring/index.js';
import type {
  BudgetSplitSummary,
  BudgetTradeoffOption,
  CandidateBuild,
  SolveRequest,
} from '../contracts/index.js';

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

function getObjectiveScore(build: CandidateBuild, policy: ObjectivePolicy): number {
  switch (policy) {
    case 'BEST_PERFORMANCE':
      return build.scores.sPerf;
    case 'BEST_VALUE':
      return build.scores.sValue;
    case 'MIN_NOISE':
      return build.scores.sQuiet;
    case 'MAX_UPGRADEABILITY':
      return build.scores.sUpgrade;
    case 'BEST_BALANCED':
    default:
      return build.scores.sOverall;
  }
}

function rankMonitorsForWorkload(
  monitors: ComponentRecord[],
  workload: WorkloadRecord,
  targetMonitorBudgetVnd: number,
): ComponentRecord[] {
  const scoreMonitor = (m: ComponentRecord): number => {
    let score = 0;
    const res = (m.resolution ?? '').toUpperCase();
    const hz = m.refreshRateHz ?? 60;
    const srgb = m.srgbCoverage ?? 90;
    const isIps = (m.panelType ?? '').toUpperCase().includes('IPS');

    if (workload.id === 'video_editing_4k') {
      if (srgb >= 99) score += 45;
      if (isIps) score += 20;
      if (res.includes('2K') || res.includes('4K')) score += 25;
    } else if (workload.id === 'gaming_2k_aaa') {
      if (res.includes('2K') || res.includes('1440')) score += 40;
      if (hz >= 144) score += 35;
      if (isIps) score += 15;
    } else {
      if (hz >= 144) score += 30;
      if (isIps) score += 20;
      if (srgb >= 99) score += 15;
    }

    if (m.priceVnd <= targetMonitorBudgetVnd) {
      score += 25;
    } else {
      score -= Math.min(35, ((m.priceVnd - targetMonitorBudgetVnd) / Math.max(1, targetMonitorBudgetVnd)) * 30);
    }
    return score;
  };

  return [...monitors].sort((a, b) => {
    const diff = scoreMonitor(b) - scoreMonitor(a);
    if (Math.abs(diff) > 0.5) return diff;
    return a.priceVnd - b.priceVnd;
  });
}

export class OptimizationSolver {
  constructor(
    private readonly compatibility = new CompatibilityEngine(),
    private readonly scoring = new ScoringEngine(),
  ) {}

  private findFeasibleBuilds(params: {
    activeComponents: ComponentRecord[];
    workload: WorkloadRecord;
    softPreferences?: SoftPreferences;
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    useIgpuMode: boolean;
    addons: BuildAddonInput[];
    peripherals: ComponentRecord[];
    budgetSplit?: BudgetSplitSummary;
    throwOnIncomplete: boolean;
  }): CandidateBuild[] {
    const {
      activeComponents,
      workload,
      softPreferences,
      pinnedSlots,
      useIgpuMode,
      addons,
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

    // Workload minimum capability filter
    const cpus = byCat.get('CPU')!;
    const mainboards = byCat.get('MAINBOARD')!;
    const rams = (byCat.get('RAM')!).filter((r) => (r.ramCapacityGb ?? 0) >= workload.minRamGb);
    const gpus = useIgpuMode
      ? [null]
      : (byCat.get('GPU')!).filter((g) => (g.vramGb ?? 0) >= workload.minVramGb);
    const psus = byCat.get('PSU')!;
    const cases = byCat.get('CASE')!;
    const coolers = byCat.get('COOLER')!;
    const ssds = (byCat.get('SSD')!).filter((s) => (s.ssdCapacityGb ?? 0) >= workload.minSsdGb);

    if (rams.length === 0 || gpus.length === 0 || ssds.length === 0) {
      if (!throwOnIncomplete) return [];
      throw new UnprocessableAppError(
        'NO_CATALOG_SOLUTION',
        'Không tìm thấy linh kiện đáp ứng ngưỡng tối thiểu cho nhu cầu đã chọn.',
      );
    }

    const sortedSsds = [...ssds].sort((a, b) => a.priceVnd - b.priceVnd);
    const ssdChoices = pinnedSlots?.SSD
      ? sortedSsds
      : [sortedSsds[0]!, ...sortedSsds.slice(1, 3)];

    const addonsPriceVnd = addons.reduce(
      (sum, a) => sum + a.component.priceVnd * Math.max(1, a.quantity),
      0,
    );
    const peripheralsTotalPriceVnd = peripherals.reduce((sum, p) => sum + p.priceVnd, 0);

    // Step 2: Generate feasible VERIFIED combinations with early physical/socket pruning
    const feasibleAll: CandidateBuild[] = [];

    for (const cpu of cpus) {
      for (const mainboard of mainboards) {
        if (!cpu.socket || !mainboard.socket || cpu.socket !== mainboard.socket) continue;

        for (const ram of rams) {
          if (
            !ram.ramType ||
            !mainboard.ramType ||
            ram.ramType !== mainboard.ramType ||
            ram.ramSticks === null ||
            mainboard.ramSlots === null ||
            ram.ramSticks > mainboard.ramSlots
          ) {
            continue;
          }

          for (const casePart of cases) {
            if (!mainboard.formFactor || !casePart.supportedFormFactors.includes(mainboard.formFactor)) {
              continue;
            }

            for (const cooler of coolers) {
              if (!cooler.supportedSockets.includes(cpu.socket)) continue;

              for (const gpu of gpus) {
                if (gpu !== null) {
                  if (
                    gpu.gpuLengthMm === null ||
                    casePart.maxGpuLengthMm === null ||
                    gpu.gpuLengthMm > casePart.maxGpuLengthMm
                  ) {
                    continue;
                  }
                }

                for (const psu of psus) {
                  for (const ssd of ssdChoices) {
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
                      addons,
                      peripherals,
                    });
                    if (!compatibility.isCompatible || compatibility.verificationStatus !== 'VERIFIED') {
                      continue;
                    }

                    const corePriceVnd =
                      cpu.priceVnd +
                      mainboard.priceVnd +
                      ram.priceVnd +
                      (gpu ? gpu.priceVnd : 0) +
                      psu.priceVnd +
                      casePart.priceVnd +
                      cooler.priceVnd +
                      ssd.priceVnd;
                    const pcTotalPriceVnd = corePriceVnd + addonsPriceVnd;
                    const totalPriceVnd = pcTotalPriceVnd + peripheralsTotalPriceVnd;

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
                      addons,
                      peripherals,
                      workload,
                      softPreferences,
                    });

                    feasibleAll.push({
                      slots: { cpu, mainboard, ram, gpu, psu, casePart, cooler, ssd },
                      useIgpu: useIgpuMode,
                      addons,
                      peripherals,
                      pcTotalPriceVnd,
                      peripheralsTotalPriceVnd,
                      totalPriceVnd,
                      budgetSplit,
                      compatibility,
                      scores,
                    });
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
    pinnedSlots?: Partial<Record<ComponentCategory, string>>;
    pinnedPeripheralIds?: string[];
  }): ComponentRecord[][] {
    const {
      activeComponents,
      workload,
      budgetVnd,
      includePeripherals,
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

    // Add non-monitor requested peripherals (cheapest in-stock option if not pinned)
    const fixedPeriphs = [...pinnedPeriphs];
    for (const cat of includePeripherals) {
      if (cat === 'MONITOR') continue;
      if (fixedPeriphs.some((p) => p.category === cat)) continue;
      const pool = activeComponents
        .filter((c) => c.category === cat)
        .sort((a, b) => a.priceVnd - b.priceVnd);
      if (pool[0]) {
        fixedPeriphs.push(pool[0]);
      }
    }

    // Phase 1: Monitor selection candidates for Two-Phase Budget Split
    const needsMonitor =
      includePeripherals.includes('MONITOR') && !fixedPeriphs.some((p) => p.category === 'MONITOR');
    if (!needsMonitor) {
      return [fixedPeriphs];
    }

    const monitors = activeComponents.filter((c) => c.category === 'MONITOR');
    if (monitors.length === 0) {
      return [fixedPeriphs];
    }

    // Reserve ~22% target budget for monitor (clamped to sensible market bounds)
    const targetMonitorBudget = Math.max(2_500_000, Math.round(budgetVnd * 0.22));
    const ranked = rankMonitorsForWorkload(monitors, workload, targetMonitorBudget);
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

    // Option 1: Switch to iGPU if currently using discrete GPU
    if (!useIgpuMode) {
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
          title: 'Dùng đồ họa tích hợp (iGPU) để tiết kiệm chi phí',
          description:
            minIgpuPrice <= budgetVnd
              ? 'Chuyển sang CPU có đồ họa tích hợp giúp cấu hình nằm gọn trong ngân sách hiện tại và dễ gắn thêm card rời sau này.'
              : 'Chuyển sang CPU có đồ họa tích hợp giúp giảm đáng kể chi phí so với lắp card rời ngay lập tức.',
          estimatedPriceVnd: minIgpuPrice,
          deltaFromBudgetVnd: minIgpuPrice - budgetVnd,
          recommendedAction: { useIgpu: true },
        });
      }
    }

    // Option 2: Detach monitor / peripherals if any were included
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

    // Option 3: Keep target build & top-up exact deficit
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
      includePeripherals = [],
      inStockOnly = true,
      topK = 3,
    } = req;

    const useIgpuMode = Boolean(
      req.useIgpu || (workload.id === 'office_igpu' && !pinnedSlots?.GPU),
    );

    const activeComponents = components.filter(
      (c) => c.isActive && c.priceVnd > 0 && (!inStockOnly || c.stockQuantity > 0),
    );
    const byId = new Map(activeComponents.map((c) => [c.id, c]));

    // Resolve pinned Tier 2 addons
    const addons: BuildAddonInput[] = [];
    for (const item of pinnedAddons) {
      const part = byId.get(item.componentId);
      if (part) addons.push({ component: part, quantity: Math.max(1, item.quantity) });
    }
    for (const expCat of ['HDD', 'CASE_FAN', 'EXPANSION_CARD'] as const) {
      const pinnedId = pinnedSlots?.[expCat];
      if (pinnedId && !addons.some((a) => a.component.id === pinnedId)) {
        const part = byId.get(pinnedId);
        if (part) addons.push({ component: part, quantity: 1 });
      }
    }

    // Phase 1: Candidate peripheral sets (Two-Phase Budget Split when Monitor/Peripherals requested)
    const peripheralOptions = this.resolveTwoPhasePeripheralOptions({
      activeComponents,
      workload,
      budgetVnd,
      includePeripherals,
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
        softPreferences,
        pinnedSlots,
        useIgpuMode,
        addons,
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

      // Keep cheapest feasible pool for accurate minFeasiblePrice reporting if all exceed budget
      if (feasibleAll.length > 0 && bestFeasiblePool.length > 0) {
        const currMin = Math.min(...feasibleAll.map((b) => b.totalPriceVnd));
        const prevMin = Math.min(...bestFeasiblePool.map((b) => b.totalPriceVnd));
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

    // Step 3: Check minimum feasible price against Budget (+ 3 Trade-off options)
    if (bestWithinBudget.length === 0) {
      let minFeasiblePrice = bestFeasiblePool[0]!.totalPriceVnd;
      for (const candidate of bestFeasiblePool) {
        if (candidate.totalPriceVnd < minFeasiblePrice) {
          minFeasiblePrice = candidate.totalPriceVnd;
        }
      }
      const deficitVnd = minFeasiblePrice - budgetVnd;
      const tradeoffOptions = this.buildTradeoffOptions({
        activeComponents,
        workload,
        budgetVnd,
        minFeasiblePriceVnd: minFeasiblePrice,
        useIgpuMode,
        addons,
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

    // BEST_VALUE constraint: prefer S_Fit >= 85 per SYSTEM_RULES §4.1
    if (objectivePolicy === 'BEST_VALUE') {
      const highFit = withinBudget.filter((b) => b.scores.sFit >= 85);
      if (highFit.length > 0) withinBudget = highFit;
    }

    withinBudget.sort((a, b) => {
      const diff = getObjectiveScore(b, objectivePolicy) - getObjectiveScore(a, objectivePolicy);
      if (Math.abs(diff) > 0.01) return diff;
      return a.totalPriceVnd - b.totalPriceVnd;
    });

    // Diversify top K by CPU+GPU pair first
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

    return selected;
  }
}
