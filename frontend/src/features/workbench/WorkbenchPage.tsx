import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Cpu,
  Eye,
  GitCompare,
  Info,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  CATEGORY_LABELS,
  CATEGORY_SHORT,
  formatVnd,
  getSlotGroup,
  partSpecLine,
} from '../../lib/format';
import type {
  BuildSnapshot,
  ComponentCategory,
  ComponentItem,
  CoreComponentCategory,
  ExpansionComponentCategory,
  GroundedBuildReview,
  ObjectivePolicy,
  PeripheralComponentCategory,
  ScoreBreakdown,
  SlotGroup,
  WorkloadItem,
} from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { PartThumbSm } from '../../components/ProductThumb';
import { ALLOCATION_META, BudgetAllocationStrip } from '../../components/BudgetAllocationStrip';
import { ProductDetailDialog } from '../../components/ProductDetailDialog';
import {
  PrintableDocumentDialog,
  type PrintableDocumentPayload,
} from '../../components/PrintableDocumentDialog';
import {
  auditPinnedWorkbenchBuild,
  evaluateCandidateTwoTier,
  getLocalCoreConflicts,
  type CoreQuantities,
  type PinnedAuditResult,
} from './workbench-compat';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const CORE_SLOTS: CoreComponentCategory[] = [
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'SSD',
  'PSU',
  'CASE',
  'COOLER',
];

const EXPANSION_SLOTS: ExpansionComponentCategory[] = ['HDD', 'CASE_FAN', 'EXPANSION_CARD'];
const PERIPHERAL_SLOTS: PeripheralComponentCategory[] = ['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO'];

const RULE_SLOT_MAP: Record<string, ComponentCategory[]> = {
  R1: ['CPU', 'MAINBOARD'],
  R2: ['RAM', 'MAINBOARD'],
  R3: ['MAINBOARD', 'CASE'],
  R4: ['PSU', 'CPU', 'GPU'],
  R5: ['PSU', 'GPU', 'CPU'],
  R6: ['GPU', 'CASE'],
  R7: ['COOLER', 'CPU', 'CASE'],
  R8: ['HDD', 'CASE'],
  R9: ['CASE_FAN', 'CASE'],
  R10: ['EXPANSION_CARD', 'MAINBOARD'],
};

interface CheckApiResponse {
  isCompatible: boolean;
  verificationStatus: 'VERIFIED' | 'PARTIAL';
  checkedRules: string[];
  issues: Array<{ ruleId: string; message: string }>;
  warnings: Array<{ code: string; message: string }>;
  totalPriceVnd: number;
  pcTotalPriceVnd?: number;
  peripheralsTotalPriceVnd?: number;
  filledSlotsCount: number;
  scores: ScoreBreakdown | null;
}

function computeWorkbenchSignature(
  slots: Partial<Record<ComponentCategory, ComponentItem>>,
  useIgpu: boolean,
  addons: Array<{ part: ComponentItem; quantity: number }>,
  peripherals: ComponentItem[],
): string {
  const coreSig = CORE_SLOTS.map((cat) => {
    const p = slots[cat];
    return p ? `${cat}:${p.id}` : `${cat}:-`;
  }).join('|');
  const addonSig = [...addons]
    .sort((a, b) => a.part.id.localeCompare(b.part.id))
    .map((a) => `${a.part.id}:${a.quantity}`)
    .join(',');
  const periphSig = [...peripherals]
    .map((p) => p.id)
    .sort()
    .join(',');
  return `${coreSig}#igpu:${useIgpu}#add:${addonSig}#per:${periphSig}`;
}

const PRESET_BUDGETS = [15_000_000, 22_000_000, 25_000_000, 32_000_000] as const;

type AutoSuggestDialogState =
  | { type: 'conflict'; messages: string[]; audit?: PinnedAuditResult }
  | { type: 'audit-advisory'; audit: PinnedAuditResult; pinnedCount: number }
  | { type: 'keep-or-replace'; pinnedCount: number; filledAllCore: boolean }
  | { type: 'pinned-failed'; reason: string; minFeasiblePriceVnd?: number }
  | { type: 'budget-too-low'; reason: string; minFeasiblePriceVnd?: number };

export function WorkbenchPage() {
  const queryClient = useQueryClient();
  const {
    user,
    workbenchSlots,
    workbenchUseIgpu,
    workbenchAddons,
    workbenchPeripherals,
    workbenchActiveTier,
    workbenchParentBuildId,
    setWorkbenchActiveTier,
    setWorkbenchUseIgpu,
    putWorkbenchPart,
    removeWorkbenchSlot,
    setWorkbenchAddonQty,
    removeWorkbenchAddon,
    removeWorkbenchPeripheral,
    cloneBuildToWorkbench,
    clearWorkbench,
    setAuthModalOpen,
    setActivePage,
    showToast,
  } = useAppStore();

  const [selectedCategory, setSelectedCategory] = useState<ComponentCategory>('CPU');
  const [searchText, setSearchText] = useState('');
  const [pickerBrand, setPickerBrand] = useState('ALL');
  const [pickerSort, setPickerSort] = useState<'price-asc' | 'price-desc'>('price-asc');
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [workloadId, setWorkloadId] = useState('gaming_2k_aaa');
  const [autoBudget, setAutoBudget] = useState(25_000_000);
  const [objectivePolicy, setObjectivePolicy] = useState<ObjectivePolicy>('BEST_BALANCED');
  const [coreQuantities, setCoreQuantities] = useState<CoreQuantities>({ RAM: 1, SSD: 1 });
  const [userPinnedCats, setUserPinnedCats] = useState<Set<ComponentCategory>>(() => new Set());

  const workloadsQuery = useQuery({
    queryKey: ['workloads'],
    queryFn: ({ signal }) => apiRequest<{ items: WorkloadItem[] }>('/catalog/workloads', { signal }),
    staleTime: 60_000,
  });
  const dynamicWorkloads = workloadsQuery.data?.items ?? [];

  // Modals & Confirm AlertDialogs
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [conflictModal, setConflictModal] = useState<{
    title: string;
    messages: string[];
    tone?: 'error' | 'warning';
  } | null>(null);
  const conflictBannerTrigger = useRef<HTMLButtonElement | null>(null);
  const [detailPart, setDetailPart] = useState<ComponentItem | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocumentPayload | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveNotes, setSaveNotes] = useState('');
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [lastAutoSuggest, setLastAutoSuggest] = useState<{
    paramsKey: string;
    buildSignature: string;
  } | null>(null);
  const [suggestDialog, setSuggestDialog] = useState<AutoSuggestDialogState | null>(null);

  // Keep selectedCategory synced with active 3-Tier tab
  useEffect(() => {
    const group = getSlotGroup(selectedCategory);
    if (group !== workbenchActiveTier) {
      if (workbenchActiveTier === 'CORE') setSelectedCategory('CPU');
      else if (workbenchActiveTier === 'EXPANSION') setSelectedCategory('HDD');
      else setSelectedCategory('MONITOR');
      setCompareMode(false);
      setCompareIds([]);
    }
  }, [workbenchActiveTier, selectedCategory]);

  // Reset Compare Mode whenever the active component category changes
  useEffect(() => {
    setCompareMode(false);
    setCompareIds([]);
  }, [selectedCategory]);

  const catalogQuery = useQuery({
    queryKey: ['catalog', 'workbench-all'],
    queryFn: ({ signal }) => apiRequest<{ items: ComponentItem[] }>('/catalog/components', { signal }),
    staleTime: 30_000,
  });

  const allParts = catalogQuery.data?.items ?? [];

  const filledCoreCount = useMemo(() => {
    let count = 0;
    for (const cat of CORE_SLOTS) {
      if (cat === 'GPU') {
        if (workbenchSlots.GPU || workbenchUseIgpu) count++;
      } else if (workbenchSlots[cat]) {
        count++;
      }
    }
    return count;
  }, [workbenchSlots, workbenchUseIgpu]);

  const hasAnyPart =
    Object.keys(workbenchSlots).length > 0 ||
    workbenchAddons.length > 0 ||
    workbenchPeripherals.length > 0;

  // Live Backend Compatibility (R1–R10 + iGPU) + Partial Live Benchmark
  const checkPayload = useMemo(
    () => ({
      componentIds: {
        ...(workbenchSlots.CPU ? { cpuId: workbenchSlots.CPU.id } : {}),
        ...(workbenchSlots.MAINBOARD ? { mainId: workbenchSlots.MAINBOARD.id } : {}),
        ...(workbenchSlots.RAM ? { ramId: workbenchSlots.RAM.id } : {}),
        ...(workbenchSlots.GPU ? { gpuId: workbenchSlots.GPU.id } : {}),
        ...(workbenchSlots.PSU ? { psuId: workbenchSlots.PSU.id } : {}),
        ...(workbenchSlots.CASE ? { caseId: workbenchSlots.CASE.id } : {}),
        ...(workbenchSlots.COOLER ? { coolerId: workbenchSlots.COOLER.id } : {}),
        ...(workbenchSlots.SSD ? { ssdId: workbenchSlots.SSD.id } : {}),
      },
      useIgpu: workbenchUseIgpu,
      quantities: coreQuantities,
      addons: workbenchAddons.map((a) => ({ componentId: a.part.id, quantity: a.quantity })),
      peripheralIds: workbenchPeripherals.map((p) => p.id),
      workloadId: workbenchUseIgpu ? 'office_igpu' : workloadId,
    }),
    [workbenchSlots, workbenchUseIgpu, workbenchAddons, workbenchPeripherals, workloadId, coreQuantities],
  );

  const checkQuery = useQuery({
    queryKey: ['workbench-check', checkPayload],
    queryFn: ({ signal }) =>
      apiRequest<CheckApiResponse>('/compatibility/check', {
        method: 'POST',
        body: JSON.stringify(checkPayload),
        signal,
      }),
    enabled: hasAnyPart,
    staleTime: 5_000,
  });

  const explainQuery = useQuery({
    queryKey: ['workbench-explain-build', checkPayload],
    queryFn: ({ signal }) =>
      apiRequest<GroundedBuildReview>('/assistant/explain-build', {
        method: 'POST',
        body: JSON.stringify(checkPayload),
        signal,
      }),
    enabled: reviewDialogOpen && hasAnyPart,
    staleTime: 10 * 60_000,
  });

  const autoSuggestMutation = useMutation({
    mutationFn: (vars: {
      mode: 'fresh' | 'keep-pinned';
      budgetVnd: number;
      targetWorkloadId: string;
      targetObjectivePolicy: ObjectivePolicy;
      useIgpu: boolean;
      pinnedSlots?: Partial<Record<ComponentCategory, string>>;
      pinnedAddons?: Array<{ componentId: string; quantity: number }>;
      pinnedPeripheralIds?: string[];
    }) =>
      apiRequest<{ builds: BuildSnapshot[] }>('/recommendations/generate', {
        method: 'POST',
        body: JSON.stringify({
          budget: vars.budgetVnd,
          workloadId: vars.targetWorkloadId,
          objectivePolicy: vars.targetObjectivePolicy,
          useIgpu: vars.useIgpu,
          ...(vars.pinnedSlots && Object.keys(vars.pinnedSlots).length > 0
            ? { pinnedSlots: vars.pinnedSlots }
            : {}),
          ...(vars.pinnedAddons && vars.pinnedAddons.length > 0
            ? { pinnedAddons: vars.pinnedAddons }
            : {}),
          ...(vars.pinnedPeripheralIds && vars.pinnedPeripheralIds.length > 0
            ? { pinnedPeripheralIds: vars.pinnedPeripheralIds }
            : {}),
        }),
      }),
    onSuccess: (res, vars) => {
      const best = res.builds[0];
      if (!best) {
        showToast('Không tìm thấy cấu hình phù hợp trong kho hiện tại');
        return;
      }
      cloneBuildToWorkbench(best, allParts);
      const nextState = useAppStore.getState();
      const nextSignature = computeWorkbenchSignature(
        nextState.workbenchSlots,
        nextState.workbenchUseIgpu,
        nextState.workbenchAddons,
        nextState.workbenchPeripherals,
      );
      if (vars.mode === 'keep-pinned') {
        const kept = new Set<ComponentCategory>();
        if (vars.pinnedSlots) {
          for (const cat of Object.keys(vars.pinnedSlots) as ComponentCategory[]) {
            if (vars.pinnedSlots[cat]) kept.add(cat);
          }
        }
        if (vars.pinnedAddons) {
          for (const a of vars.pinnedAddons) {
            const matched = allParts.find((p) => p.id === a.componentId);
            if (matched) kept.add(matched.category);
          }
        }
        if (vars.pinnedPeripheralIds) {
          for (const pid of vars.pinnedPeripheralIds) {
            const matched = allParts.find((p) => p.id === pid);
            if (matched) kept.add(matched.category);
          }
        }
        setUserPinnedCats(kept);
      } else {
        setUserPinnedCats(new Set());
      }
      setCoreQuantities({ RAM: 1, SSD: 1 });
      setLastAutoSuggest({
        paramsKey: JSON.stringify({
          workloadId: vars.targetWorkloadId,
          autoBudget: vars.budgetVnd,
          objectivePolicy: vars.targetObjectivePolicy,
        }),
        buildSignature: nextSignature,
      });
      setSuggestDialog(null);
      showToast(
        vars.mode === 'keep-pinned'
          ? 'Đã giữ linh kiện bạn chọn và tối ưu phần còn lại'
          : 'Đã điền cấu hình gợi ý tối ưu vào bàn Tự lắp',
      );
    },
    onError: (err, vars) => {
      if (err instanceof ApiClientError && (err.code === 'BUDGET_EXCEEDED' || err.code === 'NO_CATALOG_SOLUTION')) {
        const details = err.details as { minFeasiblePriceVnd?: number } | undefined;
        if (vars.mode === 'keep-pinned') {
          setSuggestDialog({
            type: 'pinned-failed',
            reason: err.message,
            minFeasiblePriceVnd: details?.minFeasiblePriceVnd,
          });
          return;
        }
        if (err.code === 'BUDGET_EXCEEDED') {
          setSuggestDialog({
            type: 'budget-too-low',
            reason: err.message,
            minFeasiblePriceVnd: details?.minFeasiblePriceVnd,
          });
          return;
        }
      }
      showToast(err instanceof ApiClientError ? err.message : 'Không thể tự động gợi ý cấu hình');
    },
  });

  function runFreshAutoSuggest(budgetOverride?: number, useIgpuOverride?: boolean) {
    const budgetVnd = budgetOverride ?? autoBudget;
    if (budgetOverride !== undefined && budgetOverride !== autoBudget) {
      setAutoBudget(budgetOverride);
    }
    autoSuggestMutation.mutate({
      mode: 'fresh',
      budgetVnd,
      targetWorkloadId: workloadId,
      targetObjectivePolicy: objectivePolicy,
      useIgpu: useIgpuOverride ?? workloadId === 'office_igpu',
    });
  }

  function runPinnedAutoSuggest(budgetOverride?: number, excludeSlots?: ComponentCategory[]) {
    const budgetVnd = budgetOverride ?? autoBudget;
    if (budgetOverride !== undefined && budgetOverride !== autoBudget) {
      setAutoBudget(budgetOverride);
    }
    const excluded = new Set<ComponentCategory>(excludeSlots ?? []);
    const pinnedSlots: Partial<Record<ComponentCategory, string>> = {};
    for (const cat of CORE_SLOTS) {
      if (excluded.has(cat)) continue;
      const part = workbenchSlots[cat];
      if (part) pinnedSlots[cat] = part.id;
    }
    const pinnedAddons = workbenchAddons
      .filter((a) => !excluded.has(a.part.category))
      .map((a) => ({
        componentId: a.part.id,
        quantity: a.quantity,
      }));
    const pinnedPeripheralIds = workbenchPeripherals
      .filter((p) => !excluded.has(p.category))
      .map((p) => p.id);
    const keepIgpu = pinnedSlots.GPU
      ? false
      : excluded.has('GPU')
        ? workloadId === 'office_igpu'
        : workbenchUseIgpu || workloadId === 'office_igpu';

    autoSuggestMutation.mutate({
      mode: 'keep-pinned',
      budgetVnd,
      targetWorkloadId: workloadId,
      targetObjectivePolicy: objectivePolicy,
      useIgpu: keepIgpu,
      pinnedSlots,
      pinnedAddons,
      pinnedPeripheralIds,
    });
  }

  const createCustomSnapshot = async () => {
    return apiRequest<BuildSnapshot>('/builds/custom', {
      method: 'POST',
      body: JSON.stringify({
        useIgpu: workbenchUseIgpu,
        componentIds: {
          cpuId: workbenchSlots.CPU!.id,
          mainId: workbenchSlots.MAINBOARD!.id,
          ramId: workbenchSlots.RAM!.id,
          ...(workbenchSlots.GPU ? { gpuId: workbenchSlots.GPU.id } : { gpuId: null }),
          psuId: workbenchSlots.PSU!.id,
          caseId: workbenchSlots.CASE!.id,
          coolerId: workbenchSlots.COOLER!.id,
          ssdId: workbenchSlots.SSD!.id,
        },
        quantities: coreQuantities,
        addons: workbenchAddons.map((a) => ({ componentId: a.part.id, quantity: a.quantity })),
        peripheralIds: workbenchPeripherals.map((p) => p.id),
        workloadId: workbenchUseIgpu ? 'office_igpu' : workloadId,
        ...(workbenchParentBuildId ? { parentBuildId: workbenchParentBuildId } : {}),
      }),
    });
  };

  const saveBuildMutation = useMutation({
    mutationFn: async () => {
      const snapshot = await createCustomSnapshot();
      return apiRequest(`/builds/${snapshot.id}/save`, {
        method: 'POST',
        body: JSON.stringify({
          customName: saveName.trim(),
          ...(saveNotes.trim() ? { notes: saveNotes.trim() } : {}),
        }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-builds'] });
      setSaveDialogOpen(false);
      setSaveName('');
      setSaveNotes('');
      showToast('Đã lưu cấu hình tự lắp vào mục Đã lưu');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể lưu cấu hình tự lắp');
    },
  });

  const addSinglePartCartMutation = useMutation({
    mutationFn: ({ componentId, quantity = 1 }: { componentId: string; quantity?: number }) =>
      apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ componentId, quantity }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      showToast('Đã thêm sản phẩm lẻ vào giỏ hàng');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng');
    },
  });

  const exportCartMutation = useMutation({
    mutationFn: async () => {
      const snapshot = await createCustomSnapshot();
      return apiRequest(`/cart/from-build/${snapshot.id}`, {
        method: 'POST',
        body: JSON.stringify({ acceptUpdatedPrices: true }),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] });
      setActivePage('cart');
      showToast('Đã đưa trọn bộ cấu hình tự lắp vào giỏ hàng');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng');
    },
  });

  const currentWorkload = useMemo(
    () => dynamicWorkloads.find((w) => w.id === workloadId),
    [dynamicWorkloads, workloadId],
  );

  const localCoreConflicts = useMemo(
    () => getLocalCoreConflicts(workbenchSlots, workbenchUseIgpu, coreQuantities, workbenchAddons),
    [workbenchSlots, workbenchUseIgpu, coreQuantities, workbenchAddons],
  );
  const compatibilityResult = checkQuery.isSuccess ? checkQuery.data : undefined;
  const issues = compatibilityResult?.issues ?? localCoreConflicts;
  const softWarnings = (compatibilityResult?.warnings ?? []).filter(
    (warning) => warning.code !== 'WARN_INCOMPLETE_SLOTS',
  );
  const hasConflict = issues.length > 0;
  const hasExpansionConflict = issues.some(
    ({ ruleId }) => ruleId === 'R8' || ruleId === 'R9' || ruleId === 'R10',
  );
  const checkError = hasAnyPart && checkQuery.isError;
  // Implements: BR-002, WF-004
  const canCommitBuild =
    filledCoreCount === 8 &&
    !hasConflict &&
    !checkQuery.isFetching &&
    compatibilityResult?.isCompatible === true;
  const isVerifiedBuild = canCommitBuild && compatibilityResult?.verificationStatus === 'VERIFIED';
  const isPartialBuild = canCommitBuild && compatibilityResult?.verificationStatus === 'PARTIAL';

  const currentWorkbenchSignature = useMemo(
    () =>
      computeWorkbenchSignature(
        workbenchSlots,
        workbenchUseIgpu,
        workbenchAddons,
        workbenchPeripherals,
      ),
    [workbenchSlots, workbenchUseIgpu, workbenchAddons, workbenchPeripherals],
  );

  const budgetOptions = useMemo(() => {
    const set = new Set<number>(PRESET_BUDGETS);
    set.add(autoBudget);
    return Array.from(set).sort((a, b) => a - b);
  }, [autoBudget]);

  function handleAutoSuggestClick() {
    if (autoSuggestMutation.isPending) return;
    if (catalogQuery.isError) {
      void catalogQuery.refetch();
      showToast('Không tải được kho linh kiện, đang thử kết nối lại...');
      return;
    }
    if (catalogQuery.isLoading || allParts.length === 0) {
      showToast('Đang tải danh sách linh kiện từ kho, vui lòng thử lại sau giây lát');
      return;
    }

    const currentParamsKey = JSON.stringify({
      workloadId,
      autoBudget,
      objectivePolicy,
      ...(hasAnyPart ? {} : { emptyUseIgpu: workbenchUseIgpu }),
    });

    // TH1a: Bàn trống -> chạy gợi ý mới luôn (tôn trọng checkbox iGPU nếu khách chủ động tích sẵn)
    if (!hasAnyPart) {
      runFreshAutoSuggest(undefined, workloadId === 'office_igpu' || workbenchUseIgpu);
      return;
    }

    // TH1b: Cấu hình hiện tại là bản gợi ý trước đó và người dùng chưa chỉnh tay món nào
    if (lastAutoSuggest && currentWorkbenchSignature === lastAutoSuggest.buildSignature) {
      if (currentParamsKey === lastAutoSuggest.paramsKey) {
        showToast('Cấu hình hiện tại đã là phương án tối ưu cho tiêu chí này');
        return;
      }
      runFreshAutoSuggest();
      return;
    }

    const pinnedCount =
      Object.keys(workbenchSlots).length + workbenchAddons.length + workbenchPeripherals.length;
    const audit = auditPinnedWorkbenchBuild({
      slots: workbenchSlots,
      useIgpu: workbenchUseIgpu,
      addons: workbenchAddons,
      peripherals: workbenchPeripherals,
      quantities: coreQuantities,
      workload: currentWorkload,
      budgetVnd: autoBudget,
    });

    // TH2: Người dùng tự chọn linh kiện VÀ đang có xung đột cứng
    if (hasConflict || audit.hasHardErrors) {
      setSuggestDialog({
        type: 'conflict',
        messages: issues.length > 0 ? issues.map((i) => i.message) : audit.items.map((i) => i.reason),
        audit,
      });
      return;
    }

    // TH2b: Không xung đột cứng nhưng có cảnh báo mềm (VRM/Tản/PSU/Wi-Fi thừa) hoặc lệch nhu cầu
    if (audit.hasSoftOrFitIssues) {
      setSuggestDialog({
        type: 'audit-advisory',
        audit,
        pinnedCount,
      });
      return;
    }

    // TH3: Người dùng tự chọn linh kiện VÀ hoàn toàn sạch cả cứng lẫn mềm
    setSuggestDialog({
      type: 'keep-or-replace',
      pinnedCount,
      filledAllCore: filledCoreCount === 8,
    });
  }

  const pcPriceLocal =
    (workbenchSlots.CPU?.priceVnd ?? 0) +
    (workbenchSlots.MAINBOARD?.priceVnd ?? 0) +
    (workbenchSlots.RAM?.priceVnd ?? 0) * Math.max(1, coreQuantities.RAM) +
    (workbenchSlots.GPU?.priceVnd ?? 0) +
    (workbenchSlots.PSU?.priceVnd ?? 0) +
    (workbenchSlots.CASE?.priceVnd ?? 0) +
    (workbenchSlots.COOLER?.priceVnd ?? 0) +
    (workbenchSlots.SSD?.priceVnd ?? 0) * Math.max(1, coreQuantities.SSD) +
    workbenchAddons.reduce((s, a) => s + a.part.priceVnd * a.quantity, 0);
  const periphPriceLocal = workbenchPeripherals.reduce((s, p) => s + p.priceVnd, 0);
  const totalPrice = pcPriceLocal + periphPriceLocal;

  const categoryStockParts = useMemo(
    () => allParts.filter((p) => p.category === selectedCategory && p.stockQuantity > 0),
    [allParts, selectedCategory],
  );

  const pickerBrands = useMemo(() => {
    const s = new Set(categoryStockParts.map((p) => p.brand).filter(Boolean));
    return ['ALL', ...Array.from(s).sort()];
  }, [categoryStockParts]);

  const evaluatedPicker = useMemo(
    () =>
      categoryStockParts.map((part) => ({
        part,
        compat: evaluateCandidateTwoTier(
          part,
          workbenchSlots,
          workbenchUseIgpu,
          workbenchAddons,
          workbenchPeripherals,
          coreQuantities,
          currentWorkload,
        ),
      })),
    [
      categoryStockParts,
      workbenchSlots,
      workbenchUseIgpu,
      workbenchAddons,
      workbenchPeripherals,
      coreQuantities,
      currentWorkload,
    ],
  );

  const hiddenIncompatibleCount = useMemo(
    () => evaluatedPicker.filter((e) => e.compat.severity === 'ERROR').length,
    [evaluatedPicker],
  );

  const pickerParts = useMemo(() => {
    let list = onlyCompatible
      ? evaluatedPicker.filter((e) => e.compat.severity !== 'ERROR')
      : evaluatedPicker;
    if (pickerBrand !== 'ALL' && pickerBrands.includes(pickerBrand)) {
      list = list.filter((e) => e.part.brand === pickerBrand);
    }
    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.part.name.toLowerCase().includes(q) ||
          e.part.brand.toLowerCase().includes(q) ||
          partSpecLine(e.part).toLowerCase().includes(q),
      );
    }
    const sevRank = (sev: 'OK' | 'WARN' | 'ERROR') => (sev === 'OK' ? 0 : sev === 'WARN' ? 1 : 2);
    return [...list].sort((a, b) => {
      const rankDiff = sevRank(a.compat.severity) - sevRank(b.compat.severity);
      if (rankDiff !== 0) return rankDiff;
      return pickerSort === 'price-desc'
        ? b.part.priceVnd - a.part.priceVnd
        : a.part.priceVnd - b.part.priceVnd;
    });
  }, [evaluatedPicker, onlyCompatible, pickerBrand, pickerBrands, searchText, pickerSort]);

  const comparedParts = useMemo(
    () => compareIds.map((id) => allParts.find((p) => p.id === id)).filter((p): p is ComponentItem => Boolean(p)),
    [compareIds, allParts],
  );

  function getCategoryIssues(cat: ComponentCategory) {
    return issues.filter((iss) => (RULE_SLOT_MAP[iss.ruleId] ?? []).includes(cat));
  }

  function exitCompareMode() {
    setCompareMode(false);
    setCompareIds([]);
  }

  function toggleComparePart(partId: string) {
    setCompareIds((prev) => {
      if (prev.includes(partId)) return prev.filter((id) => id !== partId);
      if (prev.length >= 2) return [prev[1]!, partId];
      return [...prev, partId];
    });
  }

  function isPartInstalled(part: ComponentItem) {
    const tier = getSlotGroup(part.category);
    if (tier === 'CORE') return workbenchSlots[part.category]?.id === part.id;
    if (tier === 'EXPANSION') return workbenchAddons.some((a) => a.part.id === part.id);
    return workbenchPeripherals.some((p) => p.id === part.id);
  }

  function getExpansionLimit(cat: ExpansionComponentCategory): {
    limit: number | null;
    hostLabel: string;
    unitLabel: string;
  } {
    if (cat === 'HDD') {
      return {
        limit: workbenchSlots.CASE?.driveBays35 ?? null,
        hostLabel: 'VỎ MÁY',
        unitLabel: 'ổ cứng HDD',
      };
    }
    if (cat === 'CASE_FAN') {
      return {
        limit: workbenchSlots.CASE?.maxFans120mm ?? null,
        hostLabel: 'VỎ MÁY',
        unitLabel: 'quạt thùng máy',
      };
    }
    return {
      limit: workbenchSlots.MAINBOARD?.availablePcieSlots ?? null,
      hostLabel: 'MAINBOARD',
      unitLabel: 'card mở rộng',
    };
  }

  function handleMountPart(part: ComponentItem) {
    if (getSlotGroup(part.category) === 'EXPANSION') {
      const cat = part.category as ExpansionComponentCategory;
      const { limit, hostLabel, unitLabel } = getExpansionLimit(cat);
      const currentCatQty = workbenchAddons
        .filter((a) => a.part.category === cat)
        .reduce((sum, a) => sum + Math.max(1, a.quantity), 0);
      if (limit !== null && currentCatQty >= limit) {
        showToast(
          limit === 0
            ? `${hostLabel} không có vị trí lắp ${unitLabel}.`
            : `${hostLabel} chỉ lắp tối đa ${limit} ${unitLabel}.`,
        );
        return;
      }
    }
    putWorkbenchPart(part);
    if (part.category === 'RAM' || part.category === 'SSD') {
      const key = part.category;
      setCoreQuantities((prev) => ({ ...prev, [key]: 1 }));
    }
    setUserPinnedCats((prev) => {
      const next = new Set(prev);
      next.add(part.category);
      return next;
    });
  }

  const liveScores = checkQuery.data?.scores ?? null;
  const metrics = liveScores?.metrics;
  const localBudgetAlloc = useMemo(() => {
    if (totalPrice <= 0) return null;
    const cpuPrice = workbenchSlots.CPU?.priceVnd ?? 0;
    const gpuPrice = workbenchSlots.GPU?.priceVnd ?? 0;
    const cpuPct = Math.round((cpuPrice / totalPrice) * 100);
    const gpuPct = Math.round((gpuPrice / totalPrice) * 100);
    const peripheralsPct =
      periphPriceLocal > 0 ? Math.round((periphPriceLocal / totalPrice) * 100) : 0;
    const platformPct = Math.max(0, 100 - cpuPct - gpuPct - peripheralsPct);
    return { cpuPct, gpuPct, platformPct, peripheralsPct };
  }, [workbenchSlots, periphPriceLocal, totalPrice]);
  const budgetAlloc = liveScores?.budgetAllocation ?? localBudgetAlloc;

  function renderCoreSlotCard(cat: CoreComponentCategory) {
    const part = workbenchSlots[cat];
    const isSelected = selectedCategory === cat;
    const catIssues = getCategoryIssues(cat);
    const hasIssue = catIssues.length > 0;
    const isGpuIgpu = cat === 'GPU' && workbenchUseIgpu && !part;
    const isQtySlot = (cat === 'RAM' || cat === 'SSD') && Boolean(part);
    const qty = cat === 'RAM' ? coreQuantities.RAM : cat === 'SSD' ? coreQuantities.SSD : 1;
    const maxQty =
      cat === 'RAM' && part
        ? workbenchSlots.MAINBOARD?.ramSlots && part.ramSticks
          ? Math.min(2, Math.max(1, Math.floor(workbenchSlots.MAINBOARD.ramSlots / part.ramSticks)))
          : 2
        : 2;
    const showOriginBadge = Boolean(lastAutoSuggest && part);
    const isUserPinned = userPinnedCats.has(cat);

    return (
      <div
        key={cat}
        onClick={() => {
          setSelectedCategory(cat);
          setPickerBrand('ALL');
        }}
        className={`grid cursor-pointer grid-cols-[108px_minmax(0,1fr)_auto] items-center gap-3 rounded-[8px] px-3 py-2.5 text-[13px] transition-colors ${
          hasIssue
            ? 'bg-[var(--err-soft)] shadow-[inset_2px_0_0_var(--err)]'
            : isSelected
              ? 'bg-secondary shadow-[inset_2px_0_0_var(--primary)]'
              : 'bg-secondary/35 hover:bg-secondary/80'
        }`}
      >
        <span className="text-[12.5px] font-medium text-muted-foreground">
          {CATEGORY_SHORT[cat]}
        </span>

        <div className="min-w-0">
          {part ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="truncate font-medium text-foreground">{part.name}</span>
                {showOriginBadge && (
                  <span
                    className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                      isUserPinned
                        ? 'bg-primary/15 text-foreground'
                        : 'bg-secondary text-muted-foreground'
                    }`}
                  >
                    {isUserPinned ? 'Bạn chọn' : 'Hệ thống gợi ý'}
                  </span>
                )}
                {part.isEstimated && (
                  <span
                    title="Linh kiện đang dùng điểm hiệu năng ước lượng"
                    className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn)]"
                  >
                    Ước lượng
                  </span>
                )}
              </div>
              <div className="truncate text-[11.5px] text-muted-foreground">
                {partSpecLine(part)}
              </div>
            </>
          ) : isGpuIgpu ? (
            <>
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Cpu size={12} className="shrink-0 text-muted-foreground" />
                <span className="truncate">Dùng đồ họa tích hợp sẵn trên CPU</span>
              </div>
              <div className="truncate text-[11.5px] text-muted-foreground">
                Miễn trừ card đồ họa rời
              </div>
            </>
          ) : (
            <span className="truncate italic text-muted-foreground">
              Chưa chọn — bấm chọn từ cột trái
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isQtySlot && (cat === 'RAM' || cat === 'SSD') && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-1 py-0.5"
            >
              <button
                type="button"
                disabled={qty <= 1}
                aria-label={`Giảm số lượng ${CATEGORY_SHORT[cat]}`}
                onClick={() =>
                  setCoreQuantities((prev) => ({
                    ...prev,
                    [cat]: Math.max(1, prev[cat] - 1),
                  }))
                }
                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-secondary text-foreground disabled:opacity-35"
              >
                <Minus size={10} />
              </button>
              <span className="mono w-4 text-center text-[11px] font-semibold">{qty}</span>
              <button
                type="button"
                disabled={qty >= maxQty}
                aria-label={`Tăng số lượng ${CATEGORY_SHORT[cat]}`}
                onClick={() =>
                  setCoreQuantities((prev) => ({
                    ...prev,
                    [cat]: Math.min(maxQty, prev[cat] + 1),
                  }))
                }
                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-secondary text-foreground disabled:opacity-35"
              >
                <Plus size={10} />
              </button>
            </div>
          )}

          {cat === 'GPU' && (
            <label
              onClick={(e) => e.stopPropagation()}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                workbenchUseIgpu
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-secondary text-[var(--fg-2)]'
              }`}
            >
              <input
                type="checkbox"
                checked={workbenchUseIgpu}
                onChange={(e) => setWorkbenchUseIgpu(e.target.checked)}
                className="sr-only"
              />
              <span>Dùng iGPU</span>
            </label>
          )}

          {hasIssue && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConflictModal({
                  title: `Cảnh báo tương thích tại khe ${CATEGORY_LABELS[cat]}`,
                  messages: catIssues.map((i) => i.message),
                });
              }}
              aria-label={`Xem chi tiết cảnh báo ${CATEGORY_SHORT[cat]}`}
              title="Bấm để xem chi tiết cảnh báo tương thích"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--warn-soft)] text-[var(--warn)]"
            >
              <AlertTriangle size={12} />
            </button>
          )}

          <span
            className={`mono text-[13px] font-medium ${
              part || isGpuIgpu ? 'text-foreground' : 'text-muted-foreground'
            }`}
          >
            {part ? formatVnd(part.priceVnd * qty) : isGpuIgpu ? '0 ₫' : '—'}
          </span>

          {part && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeWorkbenchSlot(cat);
                if (cat === 'RAM' || cat === 'SSD') {
                  setCoreQuantities((prev) => ({ ...prev, [cat]: 1 }));
                }
                setUserPinnedCats((prev) => {
                  const next = new Set(prev);
                  next.delete(cat);
                  return next;
                });
              }}
              aria-label={`Gỡ ${CATEGORY_SHORT[cat]}`}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground hover:text-[var(--err)]"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-2 lg:px-4">
      {/* Compact Single-Line Workbench Top Toolbar (Approved Direction A — no redundant 7/8 or title) */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-b border-border px-6 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mục đích sử dụng"
            value={workloadId}
            onChange={(e) => setWorkloadId(e.target.value)}
            className="h-[34px] rounded-full border border-input bg-card px-3 text-[12.5px] font-medium text-foreground outline-none transition-colors hover:border-primary focus:border-primary"
          >
            {dynamicWorkloads.length > 0 ? (
              dynamicWorkloads.map((wl) => (
                <option key={wl.id} value={wl.id}>
                  {wl.name}
                </option>
              ))
            ) : (
              <>
                <option value="gaming_2k_aaa">Gaming 2K AAA</option>
                <option value="gaming_1080p">Gaming 1080p</option>
                <option value="video_editing_4k">Đồ họa / Render 4K</option>
                <option value="web_dev_docker">Lập trình &amp; Đa nhiệm</option>
                <option value="office_igpu">Văn phòng (iGPU)</option>
              </>
            )}
          </select>

          <select
            aria-label="Ngân sách gợi ý"
            value={autoBudget}
            onChange={(e) => setAutoBudget(Number(e.target.value))}
            className="mono h-[34px] rounded-full border border-input bg-card px-3 text-[12.5px] font-medium text-foreground outline-none transition-colors hover:border-primary focus:border-primary"
          >
            {budgetOptions.map((val) => (
              <option key={val} value={val}>
                {val % 1_000_000 === 0
                  ? `${val / 1_000_000} triệu`
                  : formatVnd(val)}
              </option>
            ))}
          </select>

          <select
            aria-label="Ưu tiên tối ưu"
            value={objectivePolicy}
            onChange={(e) => setObjectivePolicy(e.target.value as ObjectivePolicy)}
            className="h-[34px] rounded-full border border-input bg-card px-3 text-[12.5px] font-medium text-foreground outline-none transition-colors hover:border-primary focus:border-primary"
          >
            <option value="BEST_BALANCED">Cân bằng P/P</option>
            <option value="MIN_NOISE">Chạy êm ái</option>
            <option value="MAX_UPGRADEABILITY">Dễ nâng cấp</option>
            <option value="BEST_PERFORMANCE">Hiệu năng tối đa</option>
          </select>

          <button
            type="button"
            disabled={autoSuggestMutation.isPending}
            onClick={handleAutoSuggestClick}
            className="inline-flex h-[34px] items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{autoSuggestMutation.isPending ? 'Đang gợi ý...' : 'Gợi ý tối ưu'}</span>
          </button>
        </div>
      </div>

      {/* Flat 2-Col Studio (5/12 Left Open Picker | 7/12 Right Spec Sheet) */}
      <div className="grid min-h-[calc(100vh-110px)] grid-cols-1 items-start lg:grid-cols-12">
        {/* LEFT COLUMN (5/12): Flat Open Component Picker */}
        <aside className="flex min-w-0 flex-col overflow-hidden bg-transparent p-6 lg:col-span-5 lg:h-[calc(100vh-110px)] lg:border-r lg:border-border">
          <div className="flex-none pb-2">
            {/* Slot Title + Chỉ món hợp Switch */}
            <div className="mb-2.5 flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--accent-text)]">
                Chọn {CATEGORY_LABELS[selectedCategory]}
              </div>
              {(getSlotGroup(selectedCategory) === 'CORE' ||
                getSlotGroup(selectedCategory) === 'EXPANSION') && (
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] border border-border bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-foreground">
                  <span>Chỉ món hợp</span>
                  <Switch
                    checked={onlyCompatible}
                    onCheckedChange={setOnlyCompatible}
                    aria-label="Chỉ hiện linh kiện tương thích"
                  />
                </label>
              )}
            </div>

            {/* Search + Brand + Sort on 1 Compact Row */}
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              <div className="relative min-w-[140px] flex-1">
                <Search
                  size={13}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={`Tìm trong ${CATEGORY_SHORT[selectedCategory]}...`}
                  className="h-8 rounded-full border-input bg-card pl-8 text-[12px]"
                />
              </div>

              <select
                aria-label="Lọc hãng trong khe"
                value={pickerBrand}
                onChange={(e) => setPickerBrand(e.target.value)}
                className="h-8 rounded-full border border-input bg-card px-2.5 text-[11.5px] font-medium text-foreground outline-none hover:border-primary"
              >
                {pickerBrands.map((b) => (
                  <option key={b} value={b}>
                    {b === 'ALL' ? 'Mọi hãng' : b}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sắp xếp giá"
                value={pickerSort}
                onChange={(e) => setPickerSort(e.target.value as 'price-asc' | 'price-desc')}
                className="h-8 rounded-full border border-input bg-card px-2.5 text-[11.5px] font-medium text-foreground outline-none hover:border-primary"
              >
                <option value="price-asc">Giá tăng</option>
                <option value="price-desc">Giá giảm</option>
              </select>
            </div>

            {/* Hairline Subbar (.wb-picker-subbar) with Compare Mode Toggle */}
            <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2 text-[11.5px] text-muted-foreground">
              {compareMode ? (
                <>
                  <span className="truncate font-medium text-foreground">
                    {compareIds.length === 0
                      ? 'Chọn 2 món để so sánh (0/2)'
                      : compareIds.length === 1
                        ? 'Chọn thêm 1 món nữa (1/2)'
                        : 'Đã chọn đủ 2/2 món'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={compareIds.length < 2}
                      onClick={() => setCompareOpen(true)}
                      className={`inline-flex h-[26px] shrink-0 items-center gap-1 rounded-[6px] border px-2.5 text-[11px] font-medium transition-colors disabled:opacity-45 ${
                        compareIds.length === 2
                          ? 'border-primary bg-primary text-primary-foreground hover:opacity-90'
                          : 'border-border bg-secondary text-foreground'
                      }`}
                    >
                      <GitCompare size={11} />
                      <span>So sánh ngay ({compareIds.length}/2)</span>
                    </button>
                    <button
                      type="button"
                      onClick={exitCompareMode}
                      className="inline-flex h-[26px] shrink-0 items-center rounded-[6px] border border-border bg-transparent px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:border-input hover:text-foreground"
                    >
                      Hủy
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="mono truncate">
                    Hiển thị {pickerParts.length}/{evaluatedPicker.length}
                    {onlyCompatible && hiddenIncompatibleCount > 0
                      ? ` · Ẩn ${hiddenIncompatibleCount} lệch chuẩn`
                      : ''}
                  </span>
                  <button
                    type="button"
                    disabled={pickerParts.length < 2}
                    title={
                      pickerParts.length < 2
                        ? 'Cần ít nhất 2 sản phẩm để so sánh'
                        : 'Bật chế độ chọn 2 món để so sánh'
                    }
                    onClick={() => {
                      setCompareMode(true);
                      setCompareIds([]);
                    }}
                    className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-[6px] border border-border bg-secondary px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary disabled:opacity-45"
                  >
                    <GitCompare size={11} />
                    <span>So sánh 2 món</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Hairline Candidate List (.cand-list — Click Row Directly to Mount, or Select when Compare Mode is ON) */}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {pickerParts.length === 0 ? (
              <div className="py-10 text-center text-[12.5px] text-muted-foreground">
                Không có sản phẩm phù hợp. Thử tắt &quot;Chỉ món hợp&quot; hoặc đổi từ khóa.
              </div>
            ) : (
              pickerParts.map(({ part, compat }) => {
                const installed = isPartInstalled(part);
                const checkedCompare = compareIds.includes(part.id);
                const isError = compat.severity === 'ERROR';
                const isWarn = compat.severity === 'WARN';
                return (
                  <div
                    key={part.id}
                    onClick={() => (compareMode ? toggleComparePart(part.id) : handleMountPart(part))}
                    className={`flex cursor-pointer items-center justify-between gap-2.5 border-b border-border/60 px-1.5 py-2.5 transition-colors last:border-b-0 ${
                      compareMode && checkedCompare
                        ? 'bg-primary/5 ring-1 ring-inset ring-primary/30'
                        : isError
                          ? 'bg-[var(--err-soft)]'
                          : installed
                            ? 'bg-secondary shadow-[inset_2px_0_0_var(--primary)]'
                            : isWarn
                              ? 'bg-[var(--warn-soft)]/50 hover:bg-[var(--warn-soft)]'
                              : 'hover:bg-secondary/70'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {compareMode && (
                        <input
                          type="checkbox"
                          checked={checkedCompare}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleComparePart(part.id)}
                          aria-label={`Chọn so sánh ${part.name}`}
                          className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-primary"
                        />
                      )}
                      <PartThumbSm category={part.category} imageUrl={part.imageUrl} alt={part.name} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-semibold text-foreground">
                            {part.name}
                          </span>
                          {isError && (
                            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--err-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--err)]">
                              Không tương thích
                            </span>
                          )}
                          {isWarn && (
                            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warn)]">
                              Khuyên cân nhắc
                            </span>
                          )}
                        </div>
                        <div
                          className={`truncate text-[11px] ${
                            isError
                              ? 'text-[var(--err)]'
                              : isWarn
                                ? 'text-[var(--warn)]'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {isError || isWarn ? compat.reason : partSpecLine(part)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <div className="mono text-[12.5px] font-semibold text-foreground">
                          {formatVnd(part.priceVnd)}
                        </div>
                        <div className="mono text-[10.5px] text-muted-foreground">
                          {installed ? (
                            <span className="font-medium text-[var(--ok)]">Đang lắp</span>
                          ) : (
                            `Còn ${part.stockQuantity}`
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailPart(part);
                        }}
                        title="Xem chi tiết linh kiện"
                        aria-label={`Xem chi tiết ${part.name}`}
                        className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full border border-input bg-transparent text-muted-foreground transition-colors hover:border-primary hover:bg-card hover:text-foreground"
                      >
                        <Eye size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT COLUMN (7/12): Flat Hairline 3-Tab Spec Sheet */}
        <section className="flex min-w-0 flex-col justify-between overflow-hidden bg-transparent p-8 lg:col-span-7 lg:min-h-[calc(100vh-110px)]">
          {/* Top 3 Underline Tabs + Status + Reset */}
          <div className="flex flex-none flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div
              role="tablist"
              aria-label="Phân khu bàn Tự lắp"
              className="flex items-center gap-6 text-[13.5px]"
            >
              {(
                [
                  { id: 'CORE', label: 'Lõi PC' },
                  { id: 'EXPANSION', label: 'Mở rộng' },
                  { id: 'PERIPHERAL', label: 'Ngoại vi' },
                ] as const
              ).map((tab) => {
                const active = workbenchActiveTier === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setWorkbenchActiveTier(tab.id)}
                    className={`inline-flex items-center gap-1.5 border-0 border-b-[1.5px] bg-transparent px-0 pt-0 pb-1 font-medium transition-colors ${
                      active
                        ? 'border-b-foreground text-foreground'
                        : 'border-b-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.id === 'EXPANSION' && hasExpansionConflict && (
                      <AlertTriangle
                        size={11}
                        className="text-[var(--err)]"
                        aria-label="Có xung đột phần mở rộng"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs">
              {!hasConflict && !checkError && filledCoreCount === 8 && checkQuery.isFetching ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground">
                  <span>Đang kiểm tra...</span>
                </span>
              ) : isPartialBuild ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warn-soft,rgba(245,158,11,0.14))] px-2.5 py-1 text-[11.5px] font-medium text-[var(--warn,#d97706)]">
                  <Info size={12} />
                  <span>Chưa đủ thông số xác minh</span>
                </span>
              ) : isVerifiedBuild ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ok-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ok)]">
                  <Check size={12} />
                  <span>Tương thích 100%</span>
                </span>
              ) : null}

              <button
                type="button"
                disabled={!hasAnyPart}
                onClick={() => setClearConfirmOpen(true)}
                title="Làm mới bàn Tự lắp về 0/8"
                aria-label="Làm mới bàn Tự lắp"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-input bg-transparent text-muted-foreground transition-colors hover:border-primary hover:bg-secondary hover:text-foreground disabled:opacity-40"
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>

          {hasConflict && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={(event) => {
                conflictBannerTrigger.current = event.currentTarget;
                setConflictModal({
                  title: 'Chi tiết cảnh báo tương thích',
                  messages: issues.map(({ message }) => message),
                  tone: 'error',
                });
              }}
              className="flex w-full min-w-0 flex-none cursor-pointer items-center gap-2 border-b border-[var(--err)]/25 bg-[var(--err-soft)] px-[18px] py-2 text-left text-[12px] text-[var(--err)] hover:bg-[var(--err)]/15 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--err)]"
            >
              <AlertTriangle aria-hidden="true" size={13} className="shrink-0" />
              <span className="shrink-0 font-semibold">{issues.length} xung đột</span>
              <span aria-hidden="true" className="shrink-0">–</span>
              <span className="min-w-0 truncate font-medium">{issues[0]?.message}</span>
            </button>
          )}

          {/* Compatibility API Error Strip (REQ-FE-04) */}
          {checkError && (
            <div className="flex flex-none items-center justify-between gap-2 border-b border-[var(--err)]/25 bg-[var(--err-soft)] px-[18px] py-2 text-[12px] text-[var(--err)]">
              <div className="flex min-w-0 items-center gap-2 truncate">
                <AlertTriangle size={13} className="shrink-0" />
                <span className="truncate font-medium">
                  Không thể kiểm tra tương thích lúc này. Vui lòng thử lại.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void checkQuery.refetch()}
                className="shrink-0 font-semibold underline"
              >
                Thử lại
              </button>
            </div>
          )}

          {/* Soft Warning Strip (Non-blocking advisories like redundant Wi-Fi / monitor mismatch) */}
          {!checkError && softWarnings.length > 0 && (
            <div className="flex flex-none items-center justify-between gap-2 border-b border-[var(--warn,#d97706)]/25 bg-[var(--warn-soft,rgba(245,158,11,0.12))] px-[18px] py-2 text-[12px] text-[var(--warn,#d97706)]">
              <div className="flex min-w-0 items-center gap-2 truncate">
                <Info size={13} className="shrink-0" />
                <span className="truncate font-medium">{softWarnings[0]?.message}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setConflictModal({
                    title: 'Lưu ý tối ưu cấu hình',
                    messages: softWarnings.map((w) => w.message),
                    tone: 'warning',
                  })
                }
                className="shrink-0 font-semibold underline"
              >
                {softWarnings.length > 1 ? `Xem lưu ý (${softWarnings.length})` : 'Xem lưu ý'}
              </button>
            </div>
          )}

          {/* Active Tab Workspace — Unified 3-Tab Accent Cards */}
          <div className="min-h-0 flex-1 overflow-y-auto pt-3">
            {workbenchActiveTier === 'CORE' && (
              <div>
                <div className="flex flex-col gap-1.5">{CORE_SLOTS.map((cat) => renderCoreSlotCard(cat))}</div>

                {/* Compact "Đang kèm:" Chips */}
                {(workbenchAddons.length > 0 || workbenchPeripherals.length > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                    <span>Đang kèm:</span>
                    {workbenchAddons.map((a) => (
                      <span
                        key={a.part.id}
                        className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 text-[11.5px] font-medium text-[var(--fg-2)]"
                      >
                        <button
                          type="button"
                          onClick={() => setWorkbenchActiveTier('EXPANSION')}
                          className="border-0 bg-transparent p-0 text-current"
                        >
                          {a.part.name} ×{a.quantity}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeWorkbenchAddon(a.part.id)}
                          aria-label={`Gỡ ${a.part.name}`}
                          className="border-0 bg-transparent p-0 text-muted-foreground hover:text-[var(--err)]"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                    {workbenchPeripherals.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 text-[11.5px] font-medium text-[var(--fg-2)]"
                      >
                        <button
                          type="button"
                          onClick={() => setWorkbenchActiveTier('PERIPHERAL')}
                          className="border-0 bg-transparent p-0 text-current"
                        >
                          {p.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeWorkbenchPeripheral(p.id)}
                          aria-label={`Gỡ ${p.name}`}
                          className="border-0 bg-transparent p-0 text-muted-foreground hover:text-[var(--err)]"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {workbenchActiveTier === 'EXPANSION' && (
              <div className="flex flex-col gap-2">
                {EXPANSION_SLOTS.map((cat) => {
                  const installed = workbenchAddons.filter((a) => a.part.category === cat);
                  const catQty = installed.reduce((sum, a) => sum + Math.max(1, a.quantity), 0);
                  const { limit, hostLabel, unitLabel } = getExpansionLimit(cat);
                  const atLimit = limit !== null && catQty >= limit;
                  const catIssues = getCategoryIssues(cat);
                  const isSelected = selectedCategory === cat;
                  return (
                    <div
                      key={cat}
                      onClick={() => {
                        setSelectedCategory(cat);
                        setPickerBrand('ALL');
                      }}
                      className={`cursor-pointer rounded-[8px] p-3 transition-colors ${
                        catIssues.length > 0
                          ? 'bg-[var(--err-soft)] shadow-[inset_2px_0_0_var(--err)]'
                          : isSelected
                            ? 'bg-secondary shadow-[inset_2px_0_0_var(--primary)]'
                            : 'bg-secondary/35 hover:bg-secondary/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[12.5px] font-semibold text-foreground/80">
                          {CATEGORY_LABELS[cat]}
                        </div>
                        {catIssues.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConflictModal({
                                title: `Cảnh báo tại ${CATEGORY_LABELS[cat]}`,
                                messages: catIssues.map((i) => i.message),
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--err-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--err)]"
                          >
                            <AlertTriangle size={11} />
                            <span>Xem chi tiết</span>
                          </button>
                        )}
                      </div>

                      {installed.length === 0 ? (
                        <div className="mt-1.5 text-[11.5px] text-muted-foreground/50">
                          Chưa lắp — bấm để chọn {CATEGORY_LABELS[cat].toLowerCase()} ở cột trái.
                        </div>
                      ) : (
                        <div className="mt-2 flex flex-col gap-1.5">
                          {installed.map((item) => (
                            <div
                              key={item.part.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-card px-3 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-medium text-foreground">
                                    {item.part.name}
                                  </span>
                                  {item.part.isEstimated && (
                                    <span
                                      title="Linh kiện đang dùng điểm hiệu năng ước lượng"
                                      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--warn-soft,rgba(245,158,11,0.14))] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn,#d97706)]"
                                    >
                                      Ước lượng
                                    </span>
                                  )}
                                </div>
                                <div className="mono text-[11px] text-muted-foreground">
                                  {formatVnd(item.part.priceVnd * item.quantity)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setWorkbenchAddonQty(item.part.id, item.quantity - 1);
                                  }}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-secondary text-foreground"
                                >
                                  <Minus size={11} />
                                </button>
                                <span className="mono w-5 text-center font-semibold">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={atLimit || item.quantity >= 12}
                                  aria-label={`Tăng số lượng ${item.part.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (atLimit) return;
                                    setWorkbenchAddonQty(item.part.id, item.quantity + 1);
                                  }}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-secondary text-foreground disabled:cursor-not-allowed disabled:opacity-35"
                                >
                                  <Plus size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeWorkbenchAddon(item.part.id);
                                  }}
                                  className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground hover:text-[var(--err)]"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {atLimit && catIssues.length === 0 && (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Info size={12} className="shrink-0" />
                          <span>
                            {limit === 0
                              ? `${hostLabel} không có vị trí lắp ${unitLabel}.`
                              : `${hostLabel} chỉ lắp tối đa ${limit} ${unitLabel}.`}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {workbenchActiveTier === 'PERIPHERAL' && (
              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PERIPHERAL_SLOTS.map((cat) => {
                    const installed = workbenchPeripherals.find((p) => p.category === cat);
                    const isSelected = selectedCategory === cat;
                    return (
                      <div
                        key={cat}
                        onClick={() => {
                          setSelectedCategory(cat);
                          setPickerBrand('ALL');
                        }}
                        className={`cursor-pointer rounded-[8px] p-3 transition-colors ${
                          isSelected
                            ? 'bg-secondary shadow-[inset_2px_0_0_var(--primary)]'
                            : 'bg-secondary/35 hover:bg-secondary/80'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-foreground/80">
                              {CATEGORY_LABELS[cat]}
                            </span>
                            {installed?.isEstimated && (
                              <span
                                title="Linh kiện đang dùng điểm hiệu năng ước lượng"
                                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--warn-soft,rgba(245,158,11,0.14))] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn,#d97706)]"
                              >
                                Ước lượng
                              </span>
                            )}
                          </div>
                          {installed && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeWorkbenchPeripheral(installed.id);
                              }}
                              className="border-0 bg-transparent p-0 text-muted-foreground hover:text-[var(--err)]"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                        {installed ? (
                          <div className="mt-1.5">
                            <div className="truncate text-[12.5px] font-semibold text-foreground">
                              {installed.name}
                            </div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              {partSpecLine(installed)}
                            </div>
                            <div className="mono mt-1 text-[12px] font-semibold text-[var(--accent-text)]">
                              {formatVnd(installed.priceVnd)}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1.5 text-[11.5px] text-muted-foreground/50">
                            Chưa chọn — bấm để xem {CATEGORY_LABELS[cat].toLowerCase()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Minimalist Typographic 4-Metric Live Benchmark + Static Budget Bar + Total Bar */}
          <div className="mt-6 space-y-3">
            <div className="border-t border-border pt-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <span className="text-muted-foreground">
                  {filledCoreCount === 8 && liveScores?.sBalance !== undefined
                    ? `Cân bằng CPU–GPU ${Math.round(liveScores.sBalance)}/100`
                    : 'Ước lượng hiệu năng'}
                </span>
                <span
                  className={`font-medium ${
                    isVerifiedBuild ? 'text-[var(--ok)]' : 'text-muted-foreground'
                  }`}
                >
                  {isVerifiedBuild
                    ? 'Đủ 8/8 · Tương thích hoàn toàn'
                    : `Tạm tính (${filledCoreCount}/8 món)`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-muted-foreground">Game 1080p</div>
                  <div className="mono mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-foreground">
                    {filledCoreCount > 0 && metrics ? `~${Math.round(metrics.fps1080p)} FPS` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Game AAA 2K</div>
                  <div className="mono mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-foreground">
                    {filledCoreCount > 0 && metrics ? `~${Math.round(metrics.fps2k)} FPS` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Làm việc / 4K</div>
                  <div className="mono mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-foreground">
                    {filledCoreCount > 0 && metrics ? `${Math.round(metrics.render4kScore)}/100` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Công suất &amp; Độ ồn</div>
                  <div className="mono mt-0.5 text-[17px] font-semibold tracking-[-0.02em] text-foreground">
                    {filledCoreCount > 0 && metrics
                      ? `${Math.round(metrics.estimatedWatts)}W · ${Math.round(metrics.noiseDb)} dB`
                      : '—'}
                  </div>
                </div>
              </div>
            </div>

            {totalPrice > 0 && budgetAlloc && (
              <div className="border-t border-border pt-3">
                <BudgetAllocationStrip
                  allocation={budgetAlloc}
                  action={
                    <button
                      type="button"
                      disabled={!((filledCoreCount === 8 && Boolean(liveScores)) || hasConflict)}
                      title={
                        hasConflict
                          ? 'Xem giải thích lỗi không tương thích và cách sửa'
                          : filledCoreCount === 8 && Boolean(liveScores)
                            ? 'Xem nhận xét & đánh giá chi tiết'
                            : 'Chọn đủ 8/8 linh kiện lõi PC để xem nhận xét chi tiết'
                      }
                      onClick={() => setReviewDialogOpen(true)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 text-[12px] font-medium text-foreground transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {hasConflict ? <AlertTriangle size={12} className="text-[var(--err)]" /> : <Sparkles size={12} />}
                      <span>{hasConflict ? 'Xem lỗi & nhận xét' : 'Xem chi tiết nhận xét'}</span>
                    </button>
                  }
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <div>
                <div className="text-[11.5px] text-muted-foreground">
                  Tổng tạm tính
                  {periphPriceLocal > 0 && (
                    <span className="mono">
                      {' '}
                      · PC {formatVnd(pcPriceLocal)} · Ngoại vi {formatVnd(periphPriceLocal)}
                    </span>
                  )}
                </div>
                <div className="mono text-[22px] font-semibold tracking-[-0.02em] text-foreground">
                  {formatVnd(totalPrice)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={totalPrice <= 0}
                  onClick={() => {
                    const rows = [
                      ...Object.entries(workbenchSlots)
                        .filter(([, p]) => Boolean(p))
                        .map(([cat, part]) => ({
                          category: cat,
                          name: part!.name,
                          quantity:
                            cat === 'RAM'
                              ? coreQuantities.RAM
                              : cat === 'SSD'
                                ? coreQuantities.SSD
                                : 1,
                          unitPriceVnd: part!.priceVnd,
                        })),
                      ...workbenchAddons.map((a) => ({
                        category: a.part.category,
                        name: a.part.name,
                        quantity: a.quantity,
                        unitPriceVnd: a.part.priceVnd,
                      })),
                      ...workbenchPeripherals.map((p) => ({
                        category: p.category,
                        name: p.name,
                        quantity: 1,
                        unitPriceVnd: p.priceVnd,
                      })),
                    ];
                    setPrintDoc({
                      kind: 'quote',
                      title: 'Phiếu báo giá Cấu hình Tự lắp thủ công',
                      subtitle: `${rows.length} hạng mục linh kiện`,
                      rows,
                      totalVnd: totalPrice,
                    });
                  }}
                  aria-label="In phiếu báo giá"
                  title="In phiếu báo giá"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-transparent px-3 text-[12.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-foreground hover:text-foreground disabled:opacity-40"
                >
                  <Printer size={13} aria-hidden="true" />
                  <span>Báo giá</span>
                </button>
                <button
                  type="button"
                  disabled={!canCommitBuild}
                  onClick={() => {
                    if (!user) {
                      setAuthModalOpen(true);
                      return;
                    }
                    setSaveName(`Cấu hình tự lắp ${Math.round(totalPrice / 1_000_000)}tr`);
                    setSaveDialogOpen(true);
                  }}
                  className="h-9 rounded-full border border-border bg-transparent px-4 text-[12.5px] font-medium text-[var(--fg-2)] transition-colors hover:border-foreground hover:text-foreground disabled:opacity-40"
                >
                  Lưu cấu hình
                </button>
                <button
                  type="button"
                  disabled={!canCommitBuild || exportCartMutation.isPending}
                  onClick={() => exportCartMutation.mutate()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border-0 bg-primary px-5 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <ShoppingCart size={13} aria-hidden="true" />
                  <span>Thêm vào giỏ</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      <Dialog open={Boolean(conflictModal)} onOpenChange={(o) => !o && setConflictModal(null)}>
        <DialogContent
          className="border-border bg-card text-card-foreground sm:max-w-[460px]"
          onCloseAutoFocus={(event) => {
            const trigger = conflictBannerTrigger.current;
            conflictBannerTrigger.current = null;
            if (trigger?.isConnected) {
              event.preventDefault();
              trigger.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle
              className={`flex items-center gap-2 ${
                conflictModal?.tone === 'warning'
                  ? 'text-[var(--warn,#d97706)]'
                  : 'text-[var(--err)]'
              }`}
            >
              {conflictModal?.tone === 'warning' ? (
                <Info size={17} />
              ) : (
                <AlertTriangle size={17} />
              )}
              <span>{conflictModal?.title}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {conflictModal?.tone === 'warning'
                ? 'Các lưu ý bên dưới chỉ mang tính khuyến nghị tối ưu và không chặn việc lưu hoặc đặt hàng.'
                : 'Cần xử lý hết các điểm chưa khớp bên dưới trước khi lưu hoặc thêm trọn bộ vào giỏ hàng.'}
            </DialogDescription>
          </DialogHeader>
          <ul className="my-2 list-disc space-y-1.5 pl-5 text-xs text-foreground">
            {conflictModal?.messages.map((m, idx) => (
              <li key={idx}>{m}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="button" onClick={() => setConflictModal(null)}>
              Đã hiểu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Compare 2 Parts Dialog (Splits Wi-Fi tích hợp row on Mainboard + Đang lắp / Đổi sang) */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[680px]">
          <DialogHeader>
            <DialogTitle>So sánh 2 sản phẩm ({CATEGORY_LABELS[selectedCategory]})</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Đối chiếu nhanh thông số kỹ thuật và giá để chọn món phù hợp nhất.
            </DialogDescription>
          </DialogHeader>
          {comparedParts.length === 2 && (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border bg-secondary">
                    <th className="w-36 p-3 text-left text-muted-foreground">Tiêu chí</th>
                    {comparedParts.map((p) => (
                      <th key={p.id} className="p-3 text-left font-semibold text-foreground">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="p-3 text-muted-foreground">Giá bán</td>
                    {comparedParts.map((p) => (
                      <td key={p.id} className="mono p-3 font-semibold text-[var(--accent-text)]">
                        {formatVnd(p.priceVnd)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-3 text-muted-foreground">Thông số chính</td>
                    {comparedParts.map((p) => (
                      <td key={p.id} className="p-3 text-foreground">
                        {partSpecLine(p)}
                      </td>
                    ))}
                  </tr>
                  {selectedCategory === 'CPU' && (
                    <tr>
                      <td className="p-3 text-muted-foreground">Đồ họa tích hợp</td>
                      {comparedParts.map((p) => (
                        <td key={p.id} className="p-3 font-medium text-foreground">
                          {p.hasIntegratedGpu
                            ? 'Có sẵn iGPU (xuất hình không cần card rời)'
                            : 'Không (cần card đồ họa rời)'}
                        </td>
                      ))}
                    </tr>
                  )}
                  {selectedCategory === 'MAINBOARD' && (
                    <tr>
                      <td className="p-3 text-muted-foreground">Wi-Fi tích hợp</td>
                      {comparedParts.map((p) => (
                        <td key={p.id} className="p-3 font-medium text-foreground">
                          {p.hasIntegratedWifi ? 'Có sẵn Wi-Fi tích hợp' : 'Không (cần LAN hoặc card Wi-Fi)'}
                        </td>
                      ))}
                    </tr>
                  )}
                  <tr>
                    <td className="p-3 text-muted-foreground">Thao tác</td>
                    {comparedParts.map((p) => {
                      const installed = isPartInstalled(p);
                      return (
                        <td key={p.id} className="p-3">
                          <Button
                            type="button"
                            size="sm"
                            variant={installed ? 'outline' : 'default'}
                            disabled={installed}
                            onClick={() => {
                              putWorkbenchPart(p);
                              setCompareOpen(false);
                              exitCompareMode();
                              showToast(`Đã đổi sang ${p.name}`);
                            }}
                          >
                            {installed ? 'Đang lắp' : 'Đổi sang món này'}
                          </Button>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Shared 2-Column Product Detail Dialog (Identical to Storefront) */}
      <ProductDetailDialog
        part={detailPart}
        onClose={() => setDetailPart(null)}
        context="workbench"
        compatStatus={
          detailPart &&
          (getSlotGroup(detailPart.category) === 'CORE' ||
            getSlotGroup(detailPart.category) === 'EXPANSION')
            ? (() => {
                const res = evaluateCandidateTwoTier(
                  detailPart,
                  workbenchSlots,
                  workbenchUseIgpu,
                  workbenchAddons,
                  workbenchPeripherals,
                  coreQuantities,
                  currentWorkload,
                );
                return { ok: res.ok, reason: res.reason };
              })()
            : undefined
        }
        addingToCart={addSinglePartCartMutation.isPending}
        onMountInWorkbench={(part) => handleMountPart(part)}
        onAddToCart={(part, quantity) =>
          addSinglePartCartMutation.mutate({ componentId: part.id, quantity })
        }
      />

      {/* Smart Auto-Suggest Decision & Fallback AlertDialog */}
      <Dialog
        open={Boolean(suggestDialog)}
        onOpenChange={(open) => !open && setSuggestDialog(null)}
      >
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[460px]"
        >
          {suggestDialog?.type === 'conflict' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-[var(--err)]">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>Phát hiện linh kiện xung đột</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Hiện tại có các linh kiện đang bị xung đột, bạn có muốn đổi sang phương án tối ưu khác không?
                </DialogDescription>
              </DialogHeader>
              {suggestDialog.messages.length > 0 && (
                <ul className="my-1 flex list-none flex-col gap-1.5 rounded-lg bg-[var(--err-soft)] p-3 text-xs text-[var(--err)]">
                  {suggestDialog.messages.slice(0, 3).map((msg, idx) => (
                    <li key={idx}>• {msg}</li>
                  ))}
                </ul>
              )}
              <DialogFooter className="mt-2 flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setSuggestDialog(null)}>
                  Không
                </Button>
                {suggestDialog.audit &&
                  suggestDialog.audit.problematicSlots.length > 0 &&
                  Object.keys(workbenchSlots).some(
                    (k) => !suggestDialog.audit!.problematicSlots.includes(k as ComponentCategory),
                  ) && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={autoSuggestMutation.isPending}
                      onClick={() => {
                        const bad = suggestDialog.audit!.problematicSlots;
                        setSuggestDialog(null);
                        runPinnedAutoSuggest(undefined, bad);
                      }}
                    >
                      Chỉ đổi món xung đột &amp; giữ phần còn lại
                    </Button>
                  )}
                <Button
                  type="button"
                  disabled={autoSuggestMutation.isPending}
                  onClick={() => {
                    setSuggestDialog(null);
                    runFreshAutoSuggest();
                  }}
                >
                  Có
                </Button>
              </DialogFooter>
            </>
          )}

          {suggestDialog?.type === 'audit-advisory' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-[var(--warn)]">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>Lưu ý trước khi gợi ý tối ưu</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Bạn đang chọn {suggestDialog.pinnedCount} linh kiện, nhưng có vài điểm chưa tối ưu cho mục tiêu hiện tại:
                </DialogDescription>
              </DialogHeader>
              <ul className="my-1 flex list-none flex-col gap-2 rounded-lg bg-[var(--warn-soft)] p-3 text-xs text-foreground">
                {suggestDialog.audit.items.map((item, idx) => (
                  <li key={idx}>
                    <div className="font-semibold text-[var(--warn)]">
                      • {item.partName}: {item.reason}
                    </div>
                    <div className="mt-0.5 pl-3 text-[11.5px] text-muted-foreground">
                      Ảnh hưởng: {item.impact}
                    </div>
                  </li>
                ))}
              </ul>
              <DialogFooter className="mt-2 flex-col gap-2 sm:flex-col">
                <Button
                  type="button"
                  className="w-full"
                  disabled={autoSuggestMutation.isPending}
                  onClick={() => {
                    const bad = suggestDialog.audit.problematicSlots;
                    setSuggestDialog(null);
                    runPinnedAutoSuggest(undefined, bad);
                  }}
                >
                  Đổi riêng các món chưa hợp &amp; giữ các món còn lại (Khuyên dùng)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={autoSuggestMutation.isPending || suggestDialog.audit.hasHardErrors}
                  onClick={() => {
                    setSuggestDialog(null);
                    runPinnedAutoSuggest();
                  }}
                >
                  Giữ nguyên 100% món tôi đã chọn
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={autoSuggestMutation.isPending}
                  onClick={() => {
                    setSuggestDialog(null);
                    runFreshAutoSuggest();
                  }}
                >
                  Xóa chọn tạm &amp; gợi ý trọn bộ mới
                </Button>
              </DialogFooter>
            </>
          )}

          {suggestDialog?.type === 'keep-or-replace' && (
            <>
              <DialogHeader>
                <DialogTitle>Giữ lại linh kiện đã chọn?</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Bạn đang chọn {suggestDialog.pinnedCount} linh kiện trên bàn lắp. Bạn có muốn giữ lại những linh kiện trước đó đã chọn rồi hay không?
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="mt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={autoSuggestMutation.isPending}
                  onClick={() => {
                    setSuggestDialog(null);
                    runFreshAutoSuggest();
                  }}
                >
                  Không
                </Button>
                <Button
                  type="button"
                  disabled={autoSuggestMutation.isPending}
                  onClick={() => {
                    setSuggestDialog(null);
                    runPinnedAutoSuggest();
                  }}
                >
                  Có
                </Button>
              </DialogFooter>
            </>
          )}

          {suggestDialog?.type === 'pinned-failed' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-[var(--warn)]">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>Không thể giữ toàn bộ linh kiện đã chọn</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {suggestDialog.reason}
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-lg bg-secondary/60 p-3 text-xs text-foreground">
                {suggestDialog.minFeasiblePriceVnd
                  ? `Cấu hình giữ lại các món hiện tại cần ngân sách tối thiểu ${formatVnd(suggestDialog.minFeasiblePriceVnd)}. Bạn muốn nâng ngân sách hay bỏ các món cũ để tạo cấu hình mới hoàn toàn?`
                  : 'Bạn muốn tự chỉnh lại các món đang chọn hay bỏ các món cũ để hệ thống tạo cấu hình mới hoàn toàn?'}
              </div>
              <DialogFooter className="mt-2 flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setSuggestDialog(null)}>
                  Để tôi tự chỉnh lại
                </Button>
                {suggestDialog.minFeasiblePriceVnd &&
                  suggestDialog.minFeasiblePriceVnd > autoBudget && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={autoSuggestMutation.isPending}
                      onClick={() => {
                        const nextBudget = Math.ceil(suggestDialog.minFeasiblePriceVnd! / 1_000_000) * 1_000_000;
                        setSuggestDialog(null);
                        runPinnedAutoSuggest(nextBudget);
                      }}
                    >
                      Nâng lên {Math.ceil(suggestDialog.minFeasiblePriceVnd / 1_000_000)} triệu
                    </Button>
                  )}
                <Button
                  type="button"
                  disabled={autoSuggestMutation.isPending}
                  onClick={() => {
                    setSuggestDialog(null);
                    runFreshAutoSuggest();
                  }}
                >
                  Tạo cấu hình mới hoàn toàn
                </Button>
              </DialogFooter>
            </>
          )}

          {suggestDialog?.type === 'budget-too-low' && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-[var(--warn)]">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>Ngân sách chưa đủ cho cấu hình tối thiểu</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {suggestDialog.reason}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="mt-2 flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setSuggestDialog(null)}>
                  Đóng
                </Button>
                {suggestDialog.minFeasiblePriceVnd &&
                  suggestDialog.minFeasiblePriceVnd > autoBudget && (
                    <Button
                      type="button"
                      disabled={autoSuggestMutation.isPending}
                      onClick={() => {
                        const nextBudget = Math.ceil(suggestDialog.minFeasiblePriceVnd! / 1_000_000) * 1_000_000;
                        setSuggestDialog(null);
                        runFreshAutoSuggest(nextBudget);
                      }}
                    >
                      Nâng ngân sách lên {Math.ceil(suggestDialog.minFeasiblePriceVnd / 1_000_000)} triệu
                    </Button>
                  )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm Reset Workbench AlertDialog */}
      <Dialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <DialogContent
          role="alertdialog"
          className="border-border bg-card text-card-foreground sm:max-w-[420px]"
        >
          <DialogHeader>
            <DialogTitle>Làm mới toàn bộ bàn Tự lắp?</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tất cả linh kiện đang chọn ở cả 3 tầng sẽ được gỡ về trạng thái trống 0/8.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setClearConfirmOpen(false)}>
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                clearWorkbench();
                setCoreQuantities({ RAM: 1, SSD: 1 });
                setUserPinnedCats(new Set());
                setLastAutoSuggest(null);
                setClearConfirmOpen(false);
                showToast('Đã làm mới bàn Tự lắp');
              }}
            >
              Xác nhận làm mới
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* XAI Review & Rationale Dialog */}
      <Dialog open={reviewDialogOpen} onOpenChange={setReviewDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto border-border bg-card text-card-foreground sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[18px] font-semibold">
              <Sparkles size={16} />
              <span>Nhận xét &amp; Đánh giá cấu hình tự lắp</span>
            </DialogTitle>
            {liveScores && (
              <DialogDescription className="text-[12.5px] text-muted-foreground">
                {dynamicWorkloads.find((w) => w.id === workloadId)?.name ?? workloadId}
                {liveScores.sBalance !== undefined
                  ? ` · Cân bằng CPU–GPU ${Math.round(liveScores.sBalance)}/100`
                  : ''}
              </DialogDescription>
            )}
          </DialogHeader>

          {(liveScores || hasConflict) && (
            <div className="space-y-4 py-1 text-[13px]">
              <div className="text-[11.5px] text-muted-foreground">
                {explainQuery.isFetching
                  ? 'Đang tổng hợp phân tích...'
                  : explainQuery.data?.source === 'GEMINI'
                    ? 'Phân tích động bằng AI Gemini · bám sát thông số kho'
                    : 'Phân tích theo thông số thực tế trong kho'}
              </div>

              {(() => {
                const compatNotes =
                  explainQuery.data?.compatibilityNotes && explainQuery.data.compatibilityNotes.length > 0
                    ? explainQuery.data.compatibilityNotes
                    : issues.map((i) => i.message);
                if (compatNotes.length === 0) return null;
                return (
                  <div className="rounded-xl border border-[var(--err)]/45 bg-[var(--err-soft)] p-3.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--err)]">
                      <AlertTriangle size={14} />
                      <span>Lỗi không tương thích cần sửa ({compatNotes.length})</span>
                    </div>
                    <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-foreground">
                      {compatNotes.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                );
              })()}

              {(explainQuery.data?.summary ?? liveScores?.rationale) && (
                <div className="flex items-start gap-2.5 rounded-xl bg-secondary px-4 py-3 leading-relaxed text-[var(--fg-2)]">
                  <Sparkles size={14} className="mt-1 shrink-0 text-muted-foreground" />
                  <span>{explainQuery.data?.summary ?? liveScores?.rationale}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3.5">
                  <div className="mb-1.5 text-[12.5px] font-semibold text-[var(--ok)]">
                    Điểm đạt thực tế
                  </div>
                  <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[var(--fg-2)]">
                    {(explainQuery.data?.strengths && explainQuery.data.strengths.length > 0
                      ? explainQuery.data.strengths
                      : liveScores?.pros && liveScores.pros.length > 0
                        ? liveScores.pros
                        : [`Đang lắp ${filledCoreCount}/8 linh kiện lõi PC.`]
                    ).map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-border p-3.5">
                  <div className="mb-1.5 text-[12.5px] font-semibold text-[var(--warn)]">
                    Lưu ý &amp; Giới hạn
                  </div>
                  <ul className="m-0 space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[var(--fg-2)]">
                    {(explainQuery.data?.limitations && explainQuery.data.limitations.length > 0
                      ? explainQuery.data.limitations
                      : liveScores?.tradeoffs && liveScores.tradeoffs.length > 0
                        ? liveScores.tradeoffs
                        : ['Chưa đủ 8/8 linh kiện lõi nên chưa đánh giá đầy đủ độ cân bằng và tải nguồn.']
                    ).map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {budgetAlloc && (
                <div>
                  <div className="mb-2 text-[12px] font-semibold text-foreground">
                    Phân bổ ngân sách chi tiết
                  </div>
                  <div className="border-t border-border">
                    {[
                      { ...ALLOCATION_META[0], pct: budgetAlloc.gpuPct },
                      { ...ALLOCATION_META[1], pct: budgetAlloc.platformPct },
                      { ...ALLOCATION_META[2], pct: budgetAlloc.cpuPct },
                      ...(budgetAlloc.peripheralsPct > 0
                        ? [{ ...ALLOCATION_META[3], pct: budgetAlloc.peripheralsPct }]
                        : []),
                    ].map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center justify-between border-b border-border py-2 text-[12.5px]"
                      >
                        <span className="inline-flex items-center gap-2 text-[var(--fg-2)]">
                          <span
                            aria-hidden="true"
                            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          <span>{row.longLabel}</span>
                        </span>
                        <span className="mono font-semibold text-foreground">{row.pct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" className="rounded-full" onClick={() => setReviewDialogOpen(false)}>
              Đã hiểu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Save Custom Build Dialog */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Lưu cấu hình tự lắp</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Lưu đầy đủ linh kiện lõi PC, mở rộng và ngoại vi để so sánh hoặc đặt hàng sau.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div>
              <label className="field-label" htmlFor="wb-save-name">
                Tên cấu hình
              </label>
              <Input
                id="wb-save-name"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                className="bg-background"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="wb-save-notes">
                Ghi chú (tùy chọn)
              </label>
              <Input
                id="wb-save-notes"
                value={saveNotes}
                onChange={(e) => setSaveNotes(e.target.value)}
                className="bg-background"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Hủy
            </Button>
            <Button
              type="button"
              disabled={saveName.trim().length < 2 || saveBuildMutation.isPending}
              onClick={() => saveBuildMutation.mutate()}
            >
              {saveBuildMutation.isPending ? 'Đang lưu...' : 'Xác nhận lưu'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PrintableDocumentDialog document={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
