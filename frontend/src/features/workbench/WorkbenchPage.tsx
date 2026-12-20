import { useEffect, useMemo, useState } from 'react';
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
  ObjectivePolicy,
  PeripheralComponentCategory,
  ScoreBreakdown,
  SlotGroup,
} from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { PartThumbSm } from '../../components/ProductThumb';
import { ProductDetailDialog } from '../../components/ProductDetailDialog';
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

function sumAddonsWattsLocal(
  addons: ReadonlyArray<{ part: ComponentItem; quantity: number }>,
): number {
  return addons.reduce((sum, { part, quantity }) => {
    const watts =
      part.category === 'HDD'
        ? 8
        : part.category === 'CASE_FAN'
          ? 3
          : part.category === 'EXPANSION_CARD'
            ? 10
            : 0;
    return sum + watts * Math.max(1, quantity);
  }, 0);
}

function quickCandidateCompat(
  part: ComponentItem,
  slots: Partial<Record<ComponentCategory, ComponentItem>>,
  useIgpu = false,
  addons: ReadonlyArray<{ part: ComponentItem; quantity: number }> = [],
): { ok: boolean; reason: string } {
  const cpu = slots.CPU;
  const main = slots.MAINBOARD;
  const ram = slots.RAM;
  const gpu = slots.GPU;
  const psu = slots.PSU;
  const pcCase = slots.CASE;
  const cooler = slots.COOLER;
  const effectiveUseIgpu = Boolean(useIgpu && !gpu);
  const addonWatts = sumAddonsWattsLocal(addons);

  // R1: CPU <-> Mainboard socket
  if (part.category === 'CPU') {
    if (main?.socket && part.socket && part.socket !== main.socket) {
      return { ok: false, reason: `Khác socket ${main.socket}` };
    }
    if (effectiveUseIgpu && part.hasIntegratedGpu === false) {
      return { ok: false, reason: 'CPU không có đồ họa tích hợp' };
    }
    if (cooler?.supportedSockets?.length && part.socket && !cooler.supportedSockets.includes(part.socket)) {
      return { ok: false, reason: 'Tản nhiệt đang lắp không hỗ trợ socket này' };
    }
    if (psu?.psuWattage != null && part.tdpWatts != null) {
      const req = effectiveUseIgpu
        ? part.tdpWatts + 70 + addonWatts
        : gpu?.tdpWatts != null
          ? part.tdpWatts + gpu.tdpWatts + 70 + addonWatts
          : null;
      if (req !== null && psu.psuWattage < req) {
        return { ok: false, reason: `Cần nguồn tối thiểu ${req}W (hiện có ${psu.psuWattage}W)` };
      }
    }
  }

  if (part.category === 'MAINBOARD') {
    if (cpu?.socket && part.socket && part.socket !== cpu.socket) {
      return { ok: false, reason: `Khác socket ${cpu.socket}` };
    }
    if (ram?.ramType && part.ramType && part.ramType !== ram.ramType) {
      return { ok: false, reason: `Không khớp chuẩn ${ram.ramType}` };
    }
    if (ram?.ramSticks != null && part.ramSlots != null && ram.ramSticks > part.ramSlots) {
      return { ok: false, reason: `Không đủ khe cho ${ram.ramSticks} thanh RAM` };
    }
    if (pcCase?.supportedFormFactors?.length && part.formFactor && !pcCase.supportedFormFactors.includes(part.formFactor)) {
      return { ok: false, reason: `Vỏ máy không hỗ trợ cỡ ${part.formFactor}` };
    }
    const cardQty = addons
      .filter((a) => a.part.category === 'EXPANSION_CARD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (cardQty > 0 && part.availablePcieSlots != null && cardQty > part.availablePcieSlots) {
      return { ok: false, reason: `Không đủ khe mở rộng (${part.availablePcieSlots}/${cardQty})` };
    }
  }

  if (part.category === 'RAM') {
    if (main?.ramType && part.ramType && part.ramType !== main.ramType) {
      return { ok: false, reason: `Bo mạch dùng ${main.ramType}` };
    }
    if (main?.ramSlots != null && part.ramSticks != null && part.ramSticks > main.ramSlots) {
      return { ok: false, reason: `Vượt quá ${main.ramSlots} khe RAM trên bo mạch` };
    }
  }

  if (part.category === 'GPU') {
    if (pcCase?.maxGpuLengthMm != null && part.gpuLengthMm != null && part.gpuLengthMm > pcCase.maxGpuLengthMm) {
      return { ok: false, reason: `Dài hơn khoang vỏ (${pcCase.maxGpuLengthMm}mm)` };
    }
    if (psu?.psuWattage != null && cpu?.tdpWatts != null && part.tdpWatts != null) {
      const req = cpu.tdpWatts + part.tdpWatts + 70 + addonWatts;
      if (psu.psuWattage < req) {
        return { ok: false, reason: `Cần nguồn tối thiểu ${req}W (hiện có ${psu.psuWattage}W)` };
      }
    }
    if (psu && part.has12vhpwr != null && psu.has12vhpwr != null && psu.pcie8PinCount != null) {
      if (part.has12vhpwr && !psu.has12vhpwr && psu.pcie8PinCount < 2) {
        return { ok: false, reason: 'Nguồn thiếu đầu cắm 12VHPWR hoặc 2 đầu PCIe' };
      }
      if (!part.has12vhpwr && part.pcie8PinCount != null && psu.pcie8PinCount < part.pcie8PinCount) {
        return { ok: false, reason: `Nguồn thiếu đầu PCIe 8-pin (${psu.pcie8PinCount}/${part.pcie8PinCount})` };
      }
    }
  }

  if (part.category === 'PSU') {
    if (part.eps8PinCount != null && part.eps8PinCount < 1) {
      return { ok: false, reason: 'Thiếu đầu cấp nguồn CPU EPS 8-pin' };
    }
    if (part.psuWattage != null && cpu?.tdpWatts != null) {
      const req = effectiveUseIgpu
        ? cpu.tdpWatts + 70 + addonWatts
        : gpu?.tdpWatts != null
          ? cpu.tdpWatts + gpu.tdpWatts + 70 + addonWatts
          : null;
      if (req !== null && part.psuWattage < req) {
        return { ok: false, reason: `Công suất ${part.psuWattage}W thấp hơn mức cần (${req}W)` };
      }
    }
    if (!effectiveUseIgpu && gpu && gpu.has12vhpwr != null && part.has12vhpwr != null && part.pcie8PinCount != null) {
      if (gpu.has12vhpwr && !part.has12vhpwr && part.pcie8PinCount < 2) {
        return { ok: false, reason: 'Thiếu đầu cắm 12VHPWR hoặc 2 đầu PCIe cho card' };
      }
      if (!gpu.has12vhpwr && gpu.pcie8PinCount != null && part.pcie8PinCount < gpu.pcie8PinCount) {
        return { ok: false, reason: `Thiếu đầu PCIe 8-pin (${part.pcie8PinCount}/${gpu.pcie8PinCount})` };
      }
    }
  }

  if (part.category === 'CASE') {
    if (main?.formFactor && part.supportedFormFactors?.length && !part.supportedFormFactors.includes(main.formFactor)) {
      return { ok: false, reason: `Không hỗ trợ bo mạch cỡ ${main.formFactor}` };
    }
    if (gpu?.gpuLengthMm != null && part.maxGpuLengthMm != null && gpu.gpuLengthMm > part.maxGpuLengthMm) {
      return { ok: false, reason: `Không vừa card ${gpu.gpuLengthMm}mm` };
    }
    if (cooler?.coolerType === 'AIO' && cooler.radiatorSizeMm != null && part.supportedRadiatorSizesMm?.length) {
      if (!part.supportedRadiatorSizesMm.includes(cooler.radiatorSizeMm)) {
        return { ok: false, reason: `Không hỗ trợ két nước ${cooler.radiatorSizeMm}mm` };
      }
    } else if (cooler?.coolerHeightMm != null && part.maxCoolerHeightMm != null && cooler.coolerHeightMm > part.maxCoolerHeightMm) {
      return { ok: false, reason: `Không vừa tản cao ${cooler.coolerHeightMm}mm` };
    }
    const hddQty = addons
      .filter((a) => a.part.category === 'HDD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (hddQty > 0 && part.driveBays35 != null && hddQty > part.driveBays35) {
      return { ok: false, reason: `Không đủ khay ổ cứng 3.5" (${part.driveBays35}/${hddQty})` };
    }
    const fanQty = addons
      .filter((a) => a.part.category === 'CASE_FAN')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (fanQty > 0 && part.maxFans120mm != null && fanQty > part.maxFans120mm) {
      return { ok: false, reason: `Không đủ chỗ lắp quạt (${part.maxFans120mm}/${fanQty})` };
    }
  }

  if (part.category === 'COOLER') {
    if (cpu?.socket && part.supportedSockets?.length && !part.supportedSockets.includes(cpu.socket)) {
      return { ok: false, reason: `Không hỗ trợ socket ${cpu.socket}` };
    }
    if (part.coolerType === 'AIO' && part.radiatorSizeMm != null && pcCase?.supportedRadiatorSizesMm?.length) {
      if (!pcCase.supportedRadiatorSizesMm.includes(part.radiatorSizeMm)) {
        return { ok: false, reason: `Vỏ máy không hỗ trợ két nước ${part.radiatorSizeMm}mm` };
      }
    } else if (part.coolerHeightMm != null && pcCase?.maxCoolerHeightMm != null && part.coolerHeightMm > pcCase.maxCoolerHeightMm) {
      return { ok: false, reason: `Cao hơn khoang vỏ (${pcCase.maxCoolerHeightMm}mm)` };
    }
  }

  // R8–R10: Tier 2 internal expansion
  if (part.category === 'HDD' && pcCase?.driveBays35 != null) {
    const hddQty = addons
      .filter((a) => a.part.category === 'HDD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (hddQty + 1 > pcCase.driveBays35) {
      return { ok: false, reason: `Hết khay ổ cứng 3.5" trên vỏ máy (${pcCase.driveBays35})` };
    }
  }
  if (part.category === 'CASE_FAN' && pcCase?.maxFans120mm != null) {
    const fanQty = addons
      .filter((a) => a.part.category === 'CASE_FAN')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (fanQty + 1 > pcCase.maxFans120mm) {
      return { ok: false, reason: `Hết vị trí lắp quạt trên vỏ máy (${pcCase.maxFans120mm})` };
    }
  }
  if (part.category === 'EXPANSION_CARD' && main?.availablePcieSlots != null) {
    const cardQty = addons
      .filter((a) => a.part.category === 'EXPANSION_CARD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (cardQty + 1 > main.availablePcieSlots) {
      return { ok: false, reason: `Hết khe cắm mở rộng trên bo mạch (${main.availablePcieSlots})` };
    }
  }

  return { ok: true, reason: 'Khớp chuẩn linh kiện đang lắp' };
}

function computeWorkbenchSignature(
  slots: Partial<Record<ComponentCategory, ComponentItem>>,
  useIgpu: boolean,
  addons: Array<{ part: ComponentItem; quantity: number }>,
  peripherals: ComponentItem[],
): string {
  const coreSig = CORE_SLOTS.map((cat) => {
    const p = slots[cat];
    return p ? `${cat}:${p.id}:${p.installedQuantity ?? 1}` : `${cat}:-`;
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

function getLocalCoreConflicts(
  slots: Partial<Record<ComponentCategory, ComponentItem>>,
  useIgpu: boolean,
): Array<{ ruleId: string; message: string }> {
  const list: Array<{ ruleId: string; message: string }> = [];
  const cpu = slots.CPU;
  const main = slots.MAINBOARD;
  const ram = slots.RAM;
  const gpu = slots.GPU;
  const pcCase = slots.CASE;
  const cooler = slots.COOLER;

  if (cpu?.socket && main?.socket && cpu.socket !== main.socket) {
    list.push({
      ruleId: 'R1',
      message: `CPU ${cpu.name} (${cpu.socket}) không khớp socket với bo mạch chủ ${main.name} (${main.socket}).`,
    });
  }
  if (ram?.ramType && main?.ramType && ram.ramType !== main.ramType) {
    list.push({
      ruleId: 'R2',
      message: `RAM ${ram.name} (${ram.ramType}) không tương thích chuẩn bộ nhớ của bo mạch chủ (${main.ramType}).`,
    });
  }
  if (ram?.ramSticks && main?.ramSlots && ram.ramSticks > main.ramSlots) {
    list.push({
      ruleId: 'R2',
      message: `Số thanh RAM (${ram.ramSticks}) vượt quá số khe cắm trên bo mạch chủ (${main.ramSlots}).`,
    });
  }
  if (gpu?.gpuLengthMm && pcCase?.maxGpuLengthMm && gpu.gpuLengthMm > pcCase.maxGpuLengthMm) {
    list.push({
      ruleId: 'R4',
      message: `Card đồ họa ${gpu.name} (${gpu.gpuLengthMm}mm) dài hơn khoang vỏ máy (${pcCase.maxGpuLengthMm}mm).`,
    });
  }
  if (cooler?.coolerHeightMm && pcCase?.maxCoolerHeightMm && cooler.coolerHeightMm > pcCase.maxCoolerHeightMm) {
    list.push({
      ruleId: 'R5',
      message: `Tản nhiệt ${cooler.name} (${cooler.coolerHeightMm}mm) cao hơn giới hạn vỏ máy (${pcCase.maxCoolerHeightMm}mm).`,
    });
  }
  if (
    main?.formFactor &&
    pcCase?.supportedFormFactors &&
    pcCase.supportedFormFactors.length > 0 &&
    !pcCase.supportedFormFactors.includes(main.formFactor)
  ) {
    list.push({
      ruleId: 'R6',
      message: `Bo mạch chủ chuẩn ${main.formFactor} không lắp vừa vỏ máy ${pcCase.name}.`,
    });
  }
  if (useIgpu && cpu && cpu.hasIntegratedGpu === false) {
    list.push({
      ruleId: 'R7',
      message: `CPU ${cpu.name} không có đồ họa tích hợp sẵn — cần gắn card rời hoặc đổi sang CPU có iGPU.`,
    });
  }
  return list;
}

const PRESET_BUDGETS = [15_000_000, 22_000_000, 25_000_000, 32_000_000] as const;

type AutoSuggestDialogState =
  | { type: 'conflict'; messages: string[] }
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

  // Modals & Confirm AlertDialogs
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [conflictModal, setConflictModal] = useState<{
    title: string;
    messages: string[];
    tone?: 'error' | 'warning';
  } | null>(null);
  const [detailPart, setDetailPart] = useState<ComponentItem | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveNotes, setSaveNotes] = useState('');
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
      setCompareIds([]);
    }
  }, [workbenchActiveTier, selectedCategory]);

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
      quantities: { RAM: workbenchSlots.RAM?.installedQuantity, SSD: workbenchSlots.SSD?.installedQuantity },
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
      addons: workbenchAddons.map((a) => ({ componentId: a.part.id, quantity: a.quantity })),
      peripheralIds: workbenchPeripherals.map((p) => p.id),
      workloadId: workbenchUseIgpu ? 'office_igpu' : workloadId,
    }),
    [workbenchSlots, workbenchUseIgpu, workbenchAddons, workbenchPeripherals, workloadId],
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

  function runPinnedAutoSuggest(budgetOverride?: number) {
    const budgetVnd = budgetOverride ?? autoBudget;
    if (budgetOverride !== undefined && budgetOverride !== autoBudget) {
      setAutoBudget(budgetOverride);
    }
    const pinnedSlots: Partial<Record<ComponentCategory, string>> = {};
    for (const cat of CORE_SLOTS) {
      const part = workbenchSlots[cat];
      if (part) pinnedSlots[cat] = part.id;
    }
    const pinnedAddons = workbenchAddons.map((a) => ({
      componentId: a.part.id,
      quantity: a.quantity,
    }));
    const pinnedPeripheralIds = workbenchPeripherals.map((p) => p.id);
    const keepIgpu = pinnedSlots.GPU ? false : workbenchUseIgpu || workloadId === 'office_igpu';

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
        quantities: { RAM: workbenchSlots.RAM?.installedQuantity, SSD: workbenchSlots.SSD?.installedQuantity },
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

  const localCoreConflicts = useMemo(
    () => getLocalCoreConflicts(workbenchSlots, workbenchUseIgpu),
    [workbenchSlots, workbenchUseIgpu],
  );
  const issues =
    checkQuery.isSuccess && checkQuery.data ? checkQuery.data.issues : localCoreConflicts;
  const softWarnings = (checkQuery.data?.warnings ?? []).filter(
    (w) => w.code !== 'WARN_INCOMPLETE_SLOTS',
  );
  const hasConflict = issues.length > 0;
  const hasExpansionConflict = issues.some(
    (i) => i.ruleId === 'R8' || i.ruleId === 'R9' || i.ruleId === 'R10',
  );
  const checkError = hasAnyPart && checkQuery.isError;
  const isVerifiedBuild =
    filledCoreCount === 8 &&
    !hasConflict &&
    !checkQuery.isFetching &&
    !checkError &&
    Boolean(checkQuery.data?.isCompatible) &&
    checkQuery.data?.verificationStatus === 'VERIFIED';
  const isPartialBuild =
    filledCoreCount === 8 &&
    !hasConflict &&
    !checkQuery.isFetching &&
    !checkError &&
    Boolean(checkQuery.data?.isCompatible) &&
    checkQuery.data?.verificationStatus === 'PARTIAL';
  const canCommitBuild =
    filledCoreCount === 8 &&
    Boolean(checkQuery.data?.isCompatible) &&
    !hasConflict &&
    !checkQuery.isFetching &&
    !checkError;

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

    // TH2: Người dùng tự chọn linh kiện VÀ đang có xung đột
    if (hasConflict) {
      setSuggestDialog({
        type: 'conflict',
        messages: issues.map((i) => i.message),
      });
      return;
    }

    // TH3: Người dùng tự chọn linh kiện VÀ không có xung đột
    const pinnedCount =
      Object.keys(workbenchSlots).length + workbenchAddons.length + workbenchPeripherals.length;
    setSuggestDialog({
      type: 'keep-or-replace',
      pinnedCount,
      filledAllCore: filledCoreCount === 8,
    });
  }

  const pcPriceLocal =
    Object.values(workbenchSlots).reduce((s, p) => s + (p?.priceVnd ?? 0), 0) +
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
        compat:
          getSlotGroup(selectedCategory) === 'CORE' ||
          getSlotGroup(selectedCategory) === 'EXPANSION'
            ? quickCandidateCompat(part, workbenchSlots, workbenchUseIgpu, workbenchAddons)
            : { ok: true, reason: 'Khớp chuẩn linh kiện đang lắp' },
      })),
    [categoryStockParts, selectedCategory, workbenchSlots, workbenchUseIgpu, workbenchAddons],
  );

  const hiddenIncompatibleCount = useMemo(
    () => evaluatedPicker.filter((e) => !e.compat.ok).length,
    [evaluatedPicker],
  );

  const pickerParts = useMemo(() => {
    let list = onlyCompatible ? evaluatedPicker.filter((e) => e.compat.ok) : evaluatedPicker;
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
    return [...list].sort((a, b) =>
      pickerSort === 'price-desc'
        ? b.part.priceVnd - a.part.priceVnd
        : a.part.priceVnd - b.part.priceVnd,
    );
  }, [evaluatedPicker, onlyCompatible, pickerBrand, pickerBrands, searchText, pickerSort]);

  const comparedParts = useMemo(
    () => compareIds.map((id) => allParts.find((p) => p.id === id)).filter((p): p is ComponentItem => Boolean(p)),
    [compareIds, allParts],
  );

  function getCategoryIssues(cat: ComponentCategory) {
    return issues.filter((iss) => (RULE_SLOT_MAP[iss.ruleId] ?? []).includes(cat));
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
  }

  const metrics = checkQuery.data?.scores?.metrics;
  const ringCircumference = 113.1;
  const ringOffset = ringCircumference * (1 - filledCoreCount / 8);

  function renderCoreSlotCard(cat: CoreComponentCategory, wide = false) {
    const part = workbenchSlots[cat];
    const isSelected = selectedCategory === cat;
    const catIssues = getCategoryIssues(cat);
    const hasIssue = catIssues.length > 0;
    const isGpuIgpu = cat === 'GPU' && workbenchUseIgpu && !part;

    return (
      <div
        key={cat}
        onClick={() => {
          setSelectedCategory(cat);
          setPickerBrand('ALL');
        }}
        className={`flex min-h-[60px] cursor-pointer items-center justify-between gap-2.5 rounded-[8px] px-3 py-2 transition-colors ${
          wide ? 'sm:col-span-2' : ''
        } ${
          hasIssue
            ? 'bg-[var(--err-soft)] shadow-[inset_2px_0_0_var(--err)]'
            : isSelected
              ? 'bg-secondary shadow-[inset_2px_0_0_var(--primary)]'
              : 'bg-secondary/35 hover:bg-secondary/80'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {part && <PartThumbSm category={part.category} imageUrl={part.imageUrl} alt={part.name} />}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-foreground/80">
                {CATEGORY_SHORT[cat]}
              </span>
              {part?.isEstimated && (
                <span
                  title="Linh kiện đang dùng điểm hiệu năng ước lượng"
                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[var(--warn-soft,rgba(245,158,11,0.14))] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn,#d97706)]"
                >
                  Ước lượng
                </span>
              )}
              {cat === 'GPU' && (
                <label
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-card px-2 py-0.5 text-[10px] font-medium text-foreground ring-1 ring-border"
                >
                  <input
                    type="checkbox"
                    checked={workbenchUseIgpu}
                    onChange={(e) => setWorkbenchUseIgpu(e.target.checked)}
                    className="h-2.5 w-2.5 accent-primary"
                  />
                  <span>Dùng iGPU</span>
                </label>
              )}
            </div>

            {part ? (
              <div className="mt-0.5 truncate text-[12.5px] font-semibold text-foreground">
                {part.name}
              </div>
            ) : isGpuIgpu ? (
              <div className="mt-0.5 flex items-center gap-1 text-[12px] text-[var(--fg-2)]">
                <Cpu size={12} className="text-[var(--accent-text)]" />
                <span>Đồ họa tích hợp CPU (0 ₫)</span>
              </div>
            ) : (
              <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground/50">
                Chưa chọn {CATEGORY_LABELS[cat].toLowerCase()}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {part && (
            <span className="mono text-[12px] font-semibold text-[var(--accent-text)]">
              {formatVnd(part.priceVnd)}
            </span>
          )}

          {hasIssue ? (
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
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--err)]/45 bg-[var(--err-soft)] text-[var(--err)] transition-transform hover:scale-105"
            >
              <AlertTriangle size={13} />
            </button>
          ) : part || isGpuIgpu ? (
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ok-soft)] text-[var(--ok)]">
              <Check size={11} />
            </span>
          ) : null}

          {part && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeWorkbenchSlot(cat);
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
    <div className="flex flex-col gap-2">
      {/* Borderless Studio Top Toolbar with 46×46 Progress Ring (.wb-header) */}
      <div className="flex flex-wrap items-center justify-between gap-3.5 pb-4">
        <div className="flex items-center gap-3.5">
          <div className="relative h-[46px] w-[46px] shrink-0" aria-label={`Đã lắp ${filledCoreCount} trên 8 linh kiện lõi`}>
            <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle
                cx="21"
                cy="21"
                r="18"
                fill="none"
                stroke="var(--surface-3, var(--secondary))"
                strokeWidth="3.5"
              />
              <circle
                cx="21"
                cy="21"
                r="18"
                fill="none"
                stroke={hasConflict ? 'var(--err)' : 'var(--primary)'}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <div className="mono absolute inset-0 grid place-items-center text-[11.5px] font-semibold text-foreground">
              {filledCoreCount}/8
            </div>
          </div>
          <div>
            <h1 className="m-0 text-[18px] font-semibold tracking-tight text-foreground">
              Bàn Tự lắp PC Thủ công
            </h1>
            <p className="m-0 mt-0.5 text-[12.5px] text-muted-foreground">
              Kiểm tra tương thích tự động và ước lượng hiệu năng trực tiếp theo từng linh kiện
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mục đích sử dụng"
            value={workloadId}
            onChange={(e) => setWorkloadId(e.target.value)}
            className="h-[34px] rounded-full border border-input bg-card px-3 text-[12.5px] font-medium text-foreground outline-none transition-colors hover:border-primary focus:border-primary"
          >
            <option value="gaming_2k_aaa">Gaming 2K AAA</option>
            <option value="gaming_1080p">Gaming 1080p</option>
            <option value="video_editing_4k">Đồ họa / Render 4K</option>
            <option value="web_dev_docker">Lập trình &amp; Đa nhiệm</option>
            <option value="office_igpu">Văn phòng (iGPU)</option>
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

      {/* Borderless 2-Col Studio (.wb-grid: Left Open Picker | Right Quiet Chassis Sheet) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(320px,0.54fr)_minmax(0,1fr)]">
        {/* LEFT COLUMN (.wb-left): Open Borderless Component Picker Matching preview.html:4653-4729 */}
        <aside className="flex min-w-0 flex-col overflow-hidden bg-transparent lg:h-[696px]">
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

            {/* Hairline Subbar (.wb-picker-subbar) with So sánh 2 món */}
            <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2 text-[11.5px] text-muted-foreground">
              <span className="mono truncate">
                Hiển thị {pickerParts.length}/{evaluatedPicker.length}
                {onlyCompatible && hiddenIncompatibleCount > 0
                  ? ` · Ẩn ${hiddenIncompatibleCount} lệch chuẩn`
                  : ''}
              </span>
              <button
                type="button"
                disabled={compareIds.length < 2}
                onClick={() => setCompareOpen(true)}
                className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-[6px] border border-border bg-secondary px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-primary disabled:opacity-45"
              >
                <GitCompare size={11} />
                <span>So sánh 2 món ({compareIds.length}/2)</span>
              </button>
            </div>
          </div>

          {/* Hairline Candidate List (.cand-list — Click Row Directly to Mount, No Cluttered Yellow Pill) */}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {pickerParts.length === 0 ? (
              <div className="py-10 text-center text-[12.5px] text-muted-foreground">
                Không có sản phẩm phù hợp. Thử tắt &quot;Chỉ món hợp&quot; hoặc đổi từ khóa.
              </div>
            ) : (
              pickerParts.map(({ part, compat }) => {
                const installed = isPartInstalled(part);
                const checkedCompare = compareIds.includes(part.id);
                return (
                  <div
                    key={part.id}
                    onClick={() => handleMountPart(part)}
                    className={`flex cursor-pointer items-center justify-between gap-2.5 border-b border-border/60 px-1.5 py-2.5 transition-colors last:border-b-0 ${
                      !compat.ok
                        ? 'bg-[var(--err-soft)]'
                        : installed
                          ? 'bg-secondary shadow-[inset_2px_0_0_var(--primary)]'
                          : 'hover:bg-secondary/70'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checkedCompare}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleComparePart(part.id)}
                        aria-label={`Chọn so sánh ${part.name}`}
                        className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-primary"
                      />
                      <PartThumbSm category={part.category} imageUrl={part.imageUrl} alt={part.name} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-foreground">
                          {part.name}
                        </div>
                        <div
                          className={`truncate text-[11px] ${
                            !compat.ok ? 'text-[var(--err)]' : 'text-muted-foreground'
                          }`}
                        >
                          {!compat.ok ? compat.reason : partSpecLine(part)}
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

        {/* RIGHT COLUMN (.wb-chassis-panel): Calm Borderless 3-Tab Studio Sheet */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-[14px] bg-card lg:h-[696px]">
          {/* Top 3-Tab Segmented Switch + Reset Circle */}
          <div className="flex flex-none flex-wrap items-center justify-between gap-2 border-b border-border/60 px-[18px] py-2.5">
            <div
              role="tablist"
              aria-label="Phân khu bàn Tự lắp"
              className="inline-flex gap-0.5 rounded-[8px] border border-border bg-secondary p-[3px]"
            >
              {(
                [
                  { id: 'CORE', label: `Lõi PC (${filledCoreCount}/8)` },
                  { id: 'EXPANSION', label: `Mở rộng (${workbenchAddons.length}/3)` },
                  { id: 'PERIPHERAL', label: `Ngoại vi (${workbenchPeripherals.length}/4)` },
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
                    className={`inline-flex h-[30px] items-center gap-1 rounded-[6px] px-3 text-[12.5px] transition-all ${
                      active
                        ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-sm)]'
                        : 'font-medium text-muted-foreground hover:text-foreground'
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
              {hasConflict ? (
                <button
                  type="button"
                  onClick={() =>
                    setConflictModal({
                      title: 'Danh sách xung đột cần xử lý',
                      messages: issues.map((i) => i.message),
                      tone: 'error',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--err-soft)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--err)]"
                >
                  <AlertTriangle size={12} />
                  <span>{issues.length} xung đột</span>
                </button>
              ) : hasAnyPart && checkQuery.isFetching ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground">
                  <span>Đang kiểm tra...</span>
                </span>
              ) : checkError ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warn-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--warn)]">
                  <AlertTriangle size={12} />
                  <span>Chưa kiểm tra được</span>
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

          {/* Conflict Banner Strip (#wbDiagMsg) */}
          {hasConflict && (
            <div className="flex flex-none items-center justify-between gap-2 border-b border-[var(--err)]/25 bg-[var(--err-soft)] px-[18px] py-2 text-[12px] text-[var(--err)]">
              <div className="flex min-w-0 items-center gap-2 truncate">
                <AlertTriangle size={13} className="shrink-0" />
                <span className="truncate font-medium">{issues[0]?.message}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setConflictModal({
                    title: 'Chi tiết cảnh báo tương thích',
                    messages: issues.map((i) => i.message),
                    tone: 'error',
                  })
                }
                className="shrink-0 font-semibold underline"
              >
                Xem chi tiết ({issues.length})
              </button>
            </div>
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

          {/* Active Tab Workspace (.wb-chassis — Exact 2-Zone Architectural Layout from preview.html:4585-4610) */}
          <div className="min-h-0 flex-1 overflow-y-auto px-[18px] py-3.5">
            {workbenchActiveTier === 'CORE' && (
              <div className="flex flex-col gap-4">
                {/* Zone 1: Bo mạch chủ & Linh kiện lõi */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.03em] text-muted-foreground">
                    <span>1. Bên trong thùng máy · Bo mạch chủ &amp; Linh kiện lõi</span>
                    <span className="mono normal-case font-normal">
                      {workbenchSlots.MAINBOARD
                        ? [workbenchSlots.MAINBOARD.socket, workbenchSlots.MAINBOARD.ramType]
                            .filter(Boolean)
                            .join(' · ')
                        : 'Chờ Mainboard'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {renderCoreSlotCard('MAINBOARD', true)}
                    {renderCoreSlotCard('CPU')}
                    {renderCoreSlotCard('RAM')}
                    {renderCoreSlotCard('SSD')}
                    {renderCoreSlotCard('GPU')}
                  </div>
                </div>

                {/* Zone 2: Khung vỏ · Tản nhiệt · Nguồn PSU */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.03em] text-muted-foreground">
                    <span>2. Khung vỏ · Tản nhiệt · Nguồn PSU</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {renderCoreSlotCard('CASE')}
                    {renderCoreSlotCard('COOLER')}
                    {renderCoreSlotCard('PSU', true)}
                  </div>
                </div>

                {/* Compact "Đang kèm:" Chips (.wb-attached-bar) */}
                {(workbenchAddons.length > 0 || workbenchPeripherals.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5 text-[11.5px] text-muted-foreground">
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

          {/* Inline 3-Bar Monochrome Benchmark (.wb-bench-inline) */}
          <div className="flex-none border-t border-border/60 px-[18px] py-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-muted-foreground">
              <span className="font-semibold text-foreground">
                Ước lượng hiệu năng
                {checkQuery.data?.scores?.benchmarkStatus === 'PARTIAL_LIVE' ? ' (tạm tính)' : ''}
              </span>
              {metrics && (
                <span className="mono">
                  {Math.round(metrics.estimatedWatts)}W · ~{Math.round(metrics.noiseDb)} dB
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-3.5">
              {[
                {
                  label: 'Esport 1080p',
                  val: metrics ? `~${Math.round(metrics.fps1080p)} FPS` : '—',
                  pct: metrics ? Math.min(100, Math.round((metrics.fps1080p / 240) * 100)) : 0,
                },
                {
                  label: 'AAA 2K High',
                  val: metrics ? `~${Math.round(metrics.fps2k)} FPS` : '—',
                  pct: metrics ? Math.min(100, Math.round((metrics.fps2k / 160) * 100)) : 0,
                },
                {
                  label: 'Render 4K',
                  val: metrics ? `${Math.round(metrics.render4kScore)}/100` : '—',
                  pct: metrics ? Math.round(metrics.render4kScore) : 0,
                },
              ].map((b) => (
                <div key={b.label}>
                  <div className="flex items-baseline justify-between text-[11px]">
                    <span className="text-muted-foreground">{b.label}</span>
                    <span className="mono font-semibold text-foreground">{b.val}</span>
                  </div>
                  <div className="mt-1.5 h-[5px] w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-[var(--fg-2)] transition-all duration-300"
                      style={{ width: `${b.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Footer Bar (.wb-footer-bar — Exact preview.html:1755-1773 Circular 34px Icons) */}
          <div className="mt-auto flex flex-none flex-wrap items-center justify-between gap-3 border-t border-border/60 px-[18px] py-3">
            <div>
              <div className="text-[11.5px] text-muted-foreground">
                Tổng (<span className="mono">{filledCoreCount}/8</span>)
                {periphPriceLocal > 0 && (
                  <span className="mono">
                    {' '}
                    · PC {formatVnd(pcPriceLocal)} · Ngoại vi {formatVnd(periphPriceLocal)}
                  </span>
                )}
              </div>
              <div className="mono text-[20px] font-bold tracking-tight text-[var(--accent-text)]">
                {formatVnd(totalPrice)}
              </div>
            </div>

            <div className="flex items-center gap-2">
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
                title="Lưu cấu hình"
                aria-label="Lưu cấu hình"
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border border-input bg-transparent text-foreground transition-colors hover:border-primary hover:bg-secondary disabled:opacity-40"
              >
                <BookmarkPlus size={15} aria-hidden="true" />
                <span className="sr-only">Lưu cấu hình</span>
              </button>
              <button
                type="button"
                disabled={!canCommitBuild || exportCartMutation.isPending}
                onClick={() => exportCartMutation.mutate()}
                title="Thêm trọn bộ vào giỏ hàng"
                aria-label="Thêm vào giỏ"
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <ShoppingCart size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Conflict Detail Dialog (Opened by Eye icon next to Warning Triangle) */}
      <Dialog open={Boolean(conflictModal)} onOpenChange={(o) => !o && setConflictModal(null)}>
        <DialogContent className="border-border bg-card text-card-foreground sm:max-w-[460px]">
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
            ? quickCandidateCompat(detailPart, workbenchSlots, workbenchUseIgpu, workbenchAddons)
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
              <DialogFooter className="mt-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setSuggestDialog(null)}>
                  Không
                </Button>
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
    </div>
  );
}
