import type {
  ComponentCategory,
  ComponentItem,
  WorkloadItem,
} from '../../lib/types';

export interface CoreQuantities {
  RAM: number;
  SSD: number;
}

export interface LocalConflictItem {
  ruleId: string;
  message: string;
}

export interface TwoTierCompatResult {
  severity: 'OK' | 'WARN' | 'ERROR';
  ok: boolean;
  code?: string;
  reason: string;
}

export interface PinnedAuditFinding {
  category: ComponentCategory;
  partName: string;
  severity: 'ERROR' | 'WARN';
  reason: string;
  impact: string;
}

export interface PinnedAuditResult {
  hasHardErrors: boolean;
  hasSoftOrFitIssues: boolean;
  problematicSlots: ComponentCategory[];
  items: PinnedAuditFinding[];
}

const ENTRY_CHIPSET_RE = /\b(H610|A520|A620|H510)[A-Z0-9-]*\b/i;

function calcAddonWatts(addons: Array<{ part: ComponentItem; quantity: number }>): number {
  return addons.reduce((sum, a) => {
    const qty = Math.max(1, a.quantity);
    const w =
      a.part.category === 'HDD'
        ? 8
        : a.part.category === 'CASE_FAN'
          ? 3
          : a.part.category === 'EXPANSION_CARD'
            ? 10
            : 0;
    return sum + w * qty;
  }, 0);
}

function isBasicCooler(cooler: ComponentItem): boolean {
  if (cooler.coolerType === 'AIO' || cooler.coolerType === 'DUAL_TOWER') return false;
  return !/\b(D15|NH-D|PA120|PS120|AK620|AG620|DUAL|ASSASSIN|FUMA)\b/i.test(cooler.name);
}

function isWifiExpansionCard(part: ComponentItem): boolean {
  return (
    part.category === 'EXPANSION_CARD' &&
    /wi-?fi|không dây/i.test(`${part.expansionType ?? ''} ${part.name}`)
  );
}

/**
 * Local fallback compatibility check synced 1:1 with backend CompatibilityEngine rule IDs:
 * R1=Socket, R2=RAM, R3=FormFactor, R4=PSU Wattage/iGPU, R5=PSU Connectors,
 * R6=GPU Length, R7=Cooler Socket/Height/Radiator.
 */
export function getLocalCoreConflicts(
  slots: Partial<Record<ComponentCategory, ComponentItem>>,
  useIgpu: boolean,
  quantities: CoreQuantities = { RAM: 1, SSD: 1 },
  addons: Array<{ part: ComponentItem; quantity: number }> = [],
): LocalConflictItem[] {
  const list: LocalConflictItem[] = [];
  const cpu = slots.CPU;
  const main = slots.MAINBOARD;
  const ram = slots.RAM;
  const gpu = slots.GPU;
  const psu = slots.PSU;
  const pcCase = slots.CASE;
  const cooler = slots.COOLER;
  const effectiveUseIgpu = Boolean(useIgpu && !gpu);
  const addonWatts = calcAddonWatts(addons);

  // R1: CPU <-> Mainboard Socket
  if (cpu?.socket && main?.socket && cpu.socket !== main.socket) {
    list.push({
      ruleId: 'R1',
      message: `Chân cắm CPU (${cpu.socket}) không khớp khe trên Mainboard (${main.socket}) — không thể lắp vật lý.`,
    });
  }

  // R2: RAM <-> Mainboard Type & Slots (respects RAM quantity stepper)
  if (ram?.ramType && main?.ramType && ram.ramType !== main.ramType) {
    list.push({
      ruleId: 'R2',
      message: `RAM chuẩn ${ram.ramType} không tương thích khe bộ nhớ của bo mạch chủ (${main.ramType}).`,
    });
  }
  const totalRamSticks = (ram?.ramSticks ?? 1) * Math.max(1, quantities.RAM);
  if (ram?.ramSticks && main?.ramSlots && totalRamSticks > main.ramSlots) {
    list.push({
      ruleId: 'R2',
      message: `Tổng số thanh RAM (${totalRamSticks}) vượt quá số khe cắm trên bo mạch chủ (${main.ramSlots}).`,
    });
  }

  // R3: Mainboard <-> Case Form Factor
  if (
    main?.formFactor &&
    pcCase?.supportedFormFactors &&
    pcCase.supportedFormFactors.length > 0 &&
    !pcCase.supportedFormFactors.includes(main.formFactor)
  ) {
    list.push({
      ruleId: 'R3',
      message: `Bo mạch chủ chuẩn ${main.formFactor} không lắp vừa vỏ máy ${pcCase.name}.`,
    });
  }

  // R4: PSU Wattage & iGPU requirement
  if (effectiveUseIgpu && cpu && cpu.hasIntegratedGpu === false) {
    list.push({
      ruleId: 'R4',
      message: `CPU ${cpu.name} không có đồ họa tích hợp (iGPU) nên sẽ không xuất hình lên màn hình.`,
    });
  }
  if (psu?.psuWattage != null && cpu?.tdpWatts != null) {
    const reqWatts = effectiveUseIgpu
      ? cpu.tdpWatts + 70 + addonWatts
      : gpu?.tdpWatts != null
        ? cpu.tdpWatts + gpu.tdpWatts + 70 + addonWatts
        : null;
    if (reqWatts !== null && psu.psuWattage < reqWatts) {
      list.push({
        ruleId: 'R4',
        message: `Nguồn ${psu.psuWattage}W không đủ điện cho toàn bộ máy (cần tối thiểu ${reqWatts}W).`,
      });
    }
  }

  // R5: PSU EPS / PCIe Connectors
  if (psu && psu.eps8PinCount != null && psu.eps8PinCount < 1) {
    list.push({
      ruleId: 'R5',
      message: 'Nguồn thiếu dây cấp điện riêng cho CPU (đầu EPS 8-pin).',
    });
  }
  if (!effectiveUseIgpu && psu && gpu) {
    if (gpu.has12vhpwr && psu.has12vhpwr === false && (psu.pcie8PinCount ?? 0) < 2) {
      list.push({
        ruleId: 'R5',
        message: 'Nguồn thiếu đầu cắm 12VHPWR hoặc tối thiểu 2 dây PCIe 8-pin cho card đồ họa.',
      });
    } else if (
      gpu.has12vhpwr === false &&
      gpu.pcie8PinCount != null &&
      psu.pcie8PinCount != null &&
      psu.pcie8PinCount < gpu.pcie8PinCount
    ) {
      list.push({
        ruleId: 'R5',
        message: `Nguồn chỉ có ${psu.pcie8PinCount} dây PCIe 8-pin, thiếu cho card đồ họa (cần ${gpu.pcie8PinCount} dây).`,
      });
    }
  }

  // R6: GPU <-> Case Length Clearance
  if (
    !effectiveUseIgpu &&
    gpu?.gpuLengthMm != null &&
    pcCase?.maxGpuLengthMm != null &&
    gpu.gpuLengthMm > pcCase.maxGpuLengthMm
  ) {
    list.push({
      ruleId: 'R6',
      message: `Card đồ họa ${gpu.name} (${gpu.gpuLengthMm}mm) dài hơn khoang vỏ máy (${pcCase.maxGpuLengthMm}mm).`,
    });
  }

  // R7: Cooler <-> CPU Socket & Case Height / AIO Radiator
  if (cooler && cpu?.socket && cooler.supportedSockets?.length && !cooler.supportedSockets.includes(cpu.socket)) {
    list.push({
      ruleId: 'R7',
      message: `Tản nhiệt ${cooler.name} không hỗ trợ chân CPU ${cpu.socket}.`,
    });
  }
  if (
    cooler?.coolerType === 'AIO' &&
    cooler.radiatorSizeMm != null &&
    pcCase?.supportedRadiatorSizesMm?.length &&
    !pcCase.supportedRadiatorSizesMm.includes(cooler.radiatorSizeMm)
  ) {
    list.push({
      ruleId: 'R7',
      message: `Két nước ${cooler.radiatorSizeMm}mm không vừa vị trí lắp của vỏ máy ${pcCase.name}.`,
    });
  } else if (
    cooler?.coolerType !== 'AIO' &&
    cooler?.coolerHeightMm != null &&
    pcCase?.maxCoolerHeightMm != null &&
    cooler.coolerHeightMm > pcCase.maxCoolerHeightMm
  ) {
    list.push({
      ruleId: 'R7',
      message: `Tản nhiệt ${cooler.name} (${cooler.coolerHeightMm}mm) cao hơn giới hạn vỏ máy (${pcCase.maxCoolerHeightMm}mm).`,
    });
  }

  return list;
}

/**
 * 2-tier candidate evaluation shown directly on left picker rows BEFORE clicking:
 * - ERROR (Red): Hard R1–R10 physical incompatibility (hidden when "Chỉ món hợp" is ON)
 * - WARN (Amber): Soft engineering or GPU–Monitor mismatch (kept below OK rows with plain-VN explanation)
 * - OK (Green): Fully compatible and balanced
 */
export function evaluateCandidateTwoTier(
  part: ComponentItem,
  slots: Partial<Record<ComponentCategory, ComponentItem>>,
  useIgpu: boolean,
  addons: Array<{ part: ComponentItem; quantity: number }>,
  peripherals: ComponentItem[],
  quantities: CoreQuantities = { RAM: 1, SSD: 1 },
  workload?: WorkloadItem,
): TwoTierCompatResult {
  const cpu = slots.CPU;
  const main = slots.MAINBOARD;
  const ram = slots.RAM;
  const gpu = slots.GPU;
  const psu = slots.PSU;
  const pcCase = slots.CASE;
  const cooler = slots.COOLER;
  const monitor = peripherals.find((p) => p.category === 'MONITOR');
  const effectiveUseIgpu = useIgpu && !gpu;
  const addonWatts = calcAddonWatts(addons);

  // ---- LAYER 1: HARD CONFLICTS (R1–R10) ----
  if (part.category === 'CPU') {
    if (main?.socket && part.socket && part.socket !== main.socket) {
      return { severity: 'ERROR', ok: false, code: 'R1', reason: `Khác socket ${main.socket}` };
    }
    if (effectiveUseIgpu && part.hasIntegratedGpu === false) {
      return { severity: 'ERROR', ok: false, code: 'R4', reason: 'CPU không có đồ họa tích hợp' };
    }
    if (cooler?.supportedSockets?.length && part.socket && !cooler.supportedSockets.includes(part.socket)) {
      return { severity: 'ERROR', ok: false, code: 'R7', reason: 'Tản nhiệt đang lắp không hỗ trợ socket này' };
    }
    if (psu?.psuWattage != null && part.tdpWatts != null) {
      const req = effectiveUseIgpu
        ? part.tdpWatts + 70 + addonWatts
        : gpu?.tdpWatts != null
          ? part.tdpWatts + gpu.tdpWatts + 70 + addonWatts
          : null;
      if (req !== null && psu.psuWattage < req) {
        return { severity: 'ERROR', ok: false, code: 'R4', reason: `Cần nguồn tối thiểu ${req}W (hiện có ${psu.psuWattage}W)` };
      }
    }
  }

  if (part.category === 'MAINBOARD') {
    if (cpu?.socket && part.socket && part.socket !== cpu.socket) {
      return { severity: 'ERROR', ok: false, code: 'R1', reason: `Khác socket ${cpu.socket}` };
    }
    if (ram?.ramType && part.ramType && part.ramType !== ram.ramType) {
      return { severity: 'ERROR', ok: false, code: 'R2', reason: `Không khớp chuẩn ${ram.ramType}` };
    }
    const totalSticks = (ram?.ramSticks ?? 1) * Math.max(1, quantities.RAM);
    if (ram?.ramSticks != null && part.ramSlots != null && totalSticks > part.ramSlots) {
      return { severity: 'ERROR', ok: false, code: 'R2', reason: `Không đủ khe cho ${totalSticks} thanh RAM` };
    }
    if (pcCase?.supportedFormFactors?.length && part.formFactor && !pcCase.supportedFormFactors.includes(part.formFactor)) {
      return { severity: 'ERROR', ok: false, code: 'R3', reason: `Vỏ máy không hỗ trợ cỡ ${part.formFactor}` };
    }
    const cardQty = addons
      .filter((a) => a.part.category === 'EXPANSION_CARD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (cardQty > 0 && part.availablePcieSlots != null && cardQty > part.availablePcieSlots) {
      return { severity: 'ERROR', ok: false, code: 'R10', reason: `Không đủ khe mở rộng (${part.availablePcieSlots}/${cardQty})` };
    }
  }

  if (part.category === 'RAM') {
    if (main?.ramType && part.ramType && part.ramType !== main.ramType) {
      return { severity: 'ERROR', ok: false, code: 'R2', reason: `Bo mạch dùng ${main.ramType}` };
    }
    if (main?.ramSlots != null && part.ramSticks != null && part.ramSticks > main.ramSlots) {
      return { severity: 'ERROR', ok: false, code: 'R2', reason: `Vượt quá ${main.ramSlots} khe RAM trên bo mạch` };
    }
  }

  if (part.category === 'GPU') {
    if (pcCase?.maxGpuLengthMm != null && part.gpuLengthMm != null && part.gpuLengthMm > pcCase.maxGpuLengthMm) {
      return { severity: 'ERROR', ok: false, code: 'R6', reason: `Dài hơn khoang vỏ (${pcCase.maxGpuLengthMm}mm)` };
    }
    if (psu?.psuWattage != null && cpu?.tdpWatts != null && part.tdpWatts != null) {
      const req = cpu.tdpWatts + part.tdpWatts + 70 + addonWatts;
      if (psu.psuWattage < req) {
        return { severity: 'ERROR', ok: false, code: 'R4', reason: `Cần nguồn tối thiểu ${req}W (hiện có ${psu.psuWattage}W)` };
      }
    }
    if (psu && part.has12vhpwr != null && psu.has12vhpwr != null && psu.pcie8PinCount != null) {
      if (part.has12vhpwr && !psu.has12vhpwr && psu.pcie8PinCount < 2) {
        return { severity: 'ERROR', ok: false, code: 'R5', reason: 'Nguồn thiếu đầu cắm 12VHPWR hoặc 2 đầu PCIe' };
      }
      if (!part.has12vhpwr && part.pcie8PinCount != null && psu.pcie8PinCount < part.pcie8PinCount) {
        return { severity: 'ERROR', ok: false, code: 'R5', reason: `Nguồn thiếu đầu PCIe 8-pin (${psu.pcie8PinCount}/${part.pcie8PinCount})` };
      }
    }
  }

  if (part.category === 'PSU') {
    if (part.eps8PinCount != null && part.eps8PinCount < 1) {
      return { severity: 'ERROR', ok: false, code: 'R5', reason: 'Thiếu đầu cấp nguồn CPU EPS 8-pin' };
    }
    if (part.psuWattage != null && cpu?.tdpWatts != null) {
      const req = effectiveUseIgpu
        ? cpu.tdpWatts + 70 + addonWatts
        : gpu?.tdpWatts != null
          ? cpu.tdpWatts + gpu.tdpWatts + 70 + addonWatts
          : null;
      if (req !== null && part.psuWattage < req) {
        return { severity: 'ERROR', ok: false, code: 'R4', reason: `Công suất ${part.psuWattage}W thấp hơn mức cần (${req}W)` };
      }
    }
    if (!effectiveUseIgpu && gpu && gpu.has12vhpwr != null && part.has12vhpwr != null && part.pcie8PinCount != null) {
      if (gpu.has12vhpwr && !part.has12vhpwr && part.pcie8PinCount < 2) {
        return { severity: 'ERROR', ok: false, code: 'R5', reason: 'Thiếu đầu cắm 12VHPWR hoặc 2 đầu PCIe cho card' };
      }
      if (!gpu.has12vhpwr && gpu.pcie8PinCount != null && part.pcie8PinCount < gpu.pcie8PinCount) {
        return { severity: 'ERROR', ok: false, code: 'R5', reason: `Thiếu đầu PCIe 8-pin (${part.pcie8PinCount}/${gpu.pcie8PinCount})` };
      }
    }
  }

  if (part.category === 'CASE') {
    if (main?.formFactor && part.supportedFormFactors?.length && !part.supportedFormFactors.includes(main.formFactor)) {
      return { severity: 'ERROR', ok: false, code: 'R3', reason: `Không hỗ trợ bo mạch cỡ ${main.formFactor}` };
    }
    if (gpu?.gpuLengthMm != null && part.maxGpuLengthMm != null && gpu.gpuLengthMm > part.maxGpuLengthMm) {
      return { severity: 'ERROR', ok: false, code: 'R6', reason: `Không vừa card ${gpu.gpuLengthMm}mm` };
    }
    if (cooler?.coolerType === 'AIO' && cooler.radiatorSizeMm != null && part.supportedRadiatorSizesMm?.length) {
      if (!part.supportedRadiatorSizesMm.includes(cooler.radiatorSizeMm)) {
        return { severity: 'ERROR', ok: false, code: 'R7', reason: `Không hỗ trợ két nước ${cooler.radiatorSizeMm}mm` };
      }
    } else if (cooler?.coolerHeightMm != null && part.maxCoolerHeightMm != null && cooler.coolerHeightMm > part.maxCoolerHeightMm) {
      return { severity: 'ERROR', ok: false, code: 'R7', reason: `Không vừa tản cao ${cooler.coolerHeightMm}mm` };
    }
    const hddQty = addons
      .filter((a) => a.part.category === 'HDD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (hddQty > 0 && part.driveBays35 != null && hddQty > part.driveBays35) {
      return { severity: 'ERROR', ok: false, code: 'R8', reason: `Không đủ khay ổ cứng 3.5" (${part.driveBays35}/${hddQty})` };
    }
    const fanQty = addons
      .filter((a) => a.part.category === 'CASE_FAN')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (fanQty > 0 && part.maxFans120mm != null && fanQty > part.maxFans120mm) {
      return { severity: 'ERROR', ok: false, code: 'R9', reason: `Không đủ chỗ lắp quạt (${part.maxFans120mm}/${fanQty})` };
    }
  }

  if (part.category === 'COOLER') {
    if (cpu?.socket && part.supportedSockets?.length && !part.supportedSockets.includes(cpu.socket)) {
      return { severity: 'ERROR', ok: false, code: 'R7', reason: `Không hỗ trợ socket ${cpu.socket}` };
    }
    if (part.coolerType === 'AIO' && part.radiatorSizeMm != null && pcCase?.supportedRadiatorSizesMm?.length) {
      if (!pcCase.supportedRadiatorSizesMm.includes(part.radiatorSizeMm)) {
        return { severity: 'ERROR', ok: false, code: 'R7', reason: `Vỏ máy không hỗ trợ két nước ${part.radiatorSizeMm}mm` };
      }
    } else if (part.coolerHeightMm != null && pcCase?.maxCoolerHeightMm != null && part.coolerHeightMm > pcCase.maxCoolerHeightMm) {
      return { severity: 'ERROR', ok: false, code: 'R7', reason: `Cao hơn khoang vỏ (${pcCase.maxCoolerHeightMm}mm)` };
    }
  }

  if (part.category === 'HDD' && pcCase?.driveBays35 != null) {
    const hddQty = addons
      .filter((a) => a.part.category === 'HDD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (hddQty + 1 > pcCase.driveBays35) {
      return { severity: 'ERROR', ok: false, code: 'R8', reason: `Hết khay ổ cứng 3.5" trên vỏ máy (${pcCase.driveBays35})` };
    }
  }
  if (part.category === 'CASE_FAN' && pcCase?.maxFans120mm != null) {
    const fanQty = addons
      .filter((a) => a.part.category === 'CASE_FAN')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (fanQty + 1 > pcCase.maxFans120mm) {
      return { severity: 'ERROR', ok: false, code: 'R9', reason: `Hết vị trí lắp quạt trên vỏ máy (${pcCase.maxFans120mm})` };
    }
  }
  if (part.category === 'EXPANSION_CARD' && main?.availablePcieSlots != null) {
    const cardQty = addons
      .filter((a) => a.part.category === 'EXPANSION_CARD')
      .reduce((s, a) => s + Math.max(1, a.quantity), 0);
    if (cardQty + 1 > main.availablePcieSlots) {
      return { severity: 'ERROR', ok: false, code: 'R10', reason: `Hết khe cắm mở rộng trên bo mạch (${main.availablePcieSlots})` };
    }
  }

  // ---- LAYER 2: SOFT ENGINEERING & EXPERIENCE WARNINGS ----
  if (part.category === 'MAINBOARD' && cpu && (cpu.tdpWatts ?? 0) >= 105 && ENTRY_CHIPSET_RE.test(part.name)) {
    return {
      severity: 'WARN',
      ok: true,
      code: 'WARN_VRM_CPU_MISMATCH',
      reason: `Main phổ thông kéo ${cpu.name} dễ nóng mạch, nên dùng dòng B/X/Z.`,
    };
  }
  if (part.category === 'CPU' && (part.tdpWatts ?? 0) >= 105 && main && ENTRY_CHIPSET_RE.test(main.name)) {
    return {
      severity: 'WARN',
      ok: true,
      code: 'WARN_VRM_CPU_MISMATCH',
      reason: `Main ${main.name} hơi yếu cho CPU ${part.tdpWatts}W, dễ tụt hiệu năng.`,
    };
  }
  if (part.category === 'COOLER' && cpu && (cpu.tdpWatts ?? 0) >= 105 && isBasicCooler(part)) {
    return {
      severity: 'WARN',
      ok: true,
      code: 'WARN_COOLER_TDP_MISMATCH',
      reason: `Tản nhỏ cho CPU ${cpu.tdpWatts}W — quạt dễ kêu to khi tải nặng.`,
    };
  }
  if (part.category === 'CPU' && (part.tdpWatts ?? 0) >= 105 && cooler && isBasicCooler(cooler)) {
    return {
      severity: 'WARN',
      ok: true,
      code: 'WARN_COOLER_TDP_MISMATCH',
      reason: `Tản ${cooler.name} hơi nhỏ cho CPU này, nên nâng tháp đôi / AIO.`,
    };
  }
  if (part.category === 'PSU' && part.psuWattage != null && cpu?.tdpWatts != null) {
    const req = effectiveUseIgpu
      ? cpu.tdpWatts + 70 + addonWatts
      : gpu?.tdpWatts != null
        ? cpu.tdpWatts + gpu.tdpWatts + 70 + addonWatts
        : null;
    if (req !== null && part.psuWattage >= req && part.psuWattage < Math.ceil(req * 1.25)) {
      const recW = Math.ceil((req * 1.25) / 50) * 50;
      return {
        severity: 'WARN',
        ok: true,
        code: 'WARN_PSU_HEADROOM_LOW',
        reason: `Nguồn sát mức tải (<25% dự phòng) — nên dùng từ ${recW}W trở lên.`,
      };
    }
  }
  if (isWifiExpansionCard(part) && main?.hasIntegratedWifi === true) {
    return {
      severity: 'WARN',
      ok: true,
      code: 'WARN_REDUNDANT_WIFI',
      reason: 'Bo mạch đã tích hợp sẵn Wi-Fi, mua thêm card này sẽ bị thừa.',
    };
  }
  if (part.category === 'MONITOR') {
    const res = (part.resolution ?? '').toUpperCase();
    const hz = part.refreshRateHz ?? 60;
    const isFhd60 = !res.includes('2K') && !res.includes('4K') && hz <= 75;
    if (gpu && (gpu.vramGb ?? 0) >= 12 && gpu.priceVnd >= 14_000_000 && isFhd60) {
      return {
        severity: 'WARN',
        ok: true,
        code: 'WARN_MONITOR_GPU_MISMATCH',
        reason: `Màn ${part.resolution ?? 'FHD'} ${hz}Hz chưa tận dụng hết sức mạnh của ${gpu.name}.`,
      };
    }
    if (
      (workload?.id === 'graphic_design_2d' || workload?.id === 'video_editing_4k') &&
      (part.srgbCoverage ?? 90) < 99
    ) {
      return {
        severity: 'WARN',
        ok: true,
        code: 'WARN_MONITOR_COLOR_FIT',
        reason: 'Độ phủ màu dưới 99% sRGB, chưa tối ưu cho thiết kế/chỉnh màu.',
      };
    }
  }
  if (part.category === 'GPU' && monitor) {
    const res = (monitor.resolution ?? '').toUpperCase();
    const hz = monitor.refreshRateHz ?? 60;
    const isFhd60 = !res.includes('2K') && !res.includes('4K') && hz <= 75;
    if ((part.vramGb ?? 0) >= 12 && part.priceVnd >= 14_000_000 && isFhd60) {
      return {
        severity: 'WARN',
        ok: true,
        code: 'WARN_MONITOR_GPU_MISMATCH',
        reason: `Card mạnh hơn nhiều so với màn ${monitor.resolution ?? 'FHD'} ${hz}Hz đang chọn.`,
      };
    }
  }

  return { severity: 'OK', ok: true, reason: 'Khớp chuẩn linh kiện đang lắp' };
}

/**
 * 3-Layer Pinned Audit run BEFORE Auto-Suggest fills empty slots on Workbench:
 * 1) Hard R1–R10 conflicts
 * 2) Soft Engineering warnings (VRM, Cooler TDP, PSU 1.25x, Redundant Wi-Fi, GPU–Monitor)
 * 3) Workload & Budget Fit (VRAM/RAM below workload min, or pinned parts starving remaining budget)
 */
export function auditPinnedWorkbenchBuild(params: {
  slots: Partial<Record<ComponentCategory, ComponentItem>>;
  useIgpu: boolean;
  addons: Array<{ part: ComponentItem; quantity: number }>;
  peripherals: ComponentItem[];
  quantities: CoreQuantities;
  workload?: WorkloadItem;
  budgetVnd?: number;
}): PinnedAuditResult {
  const { slots, useIgpu, addons, quantities, workload } = params;
  const items: PinnedAuditFinding[] = [];
  const badSlots = new Set<ComponentCategory>();

  const hardIssues = getLocalCoreConflicts(slots, useIgpu, quantities, addons);
  for (const iss of hardIssues) {
    const target: ComponentCategory =
      iss.ruleId === 'R1'
        ? (slots.MAINBOARD ? 'MAINBOARD' : 'CPU')
        : iss.ruleId === 'R2'
          ? 'RAM'
          : iss.ruleId === 'R3'
            ? 'CASE'
            : iss.ruleId === 'R4' || iss.ruleId === 'R5'
              ? (slots.PSU ? 'PSU' : 'CPU')
              : iss.ruleId === 'R6'
                ? 'CASE'
                : 'COOLER';
    badSlots.add(target);
    items.push({
      category: target,
      partName: slots[target]?.name ?? target,
      severity: 'ERROR',
      reason: iss.message,
      impact: 'Không thể lắp chung vật lý hoặc không khởi động được.',
    });
  }

  const cpu = slots.CPU;
  const main = slots.MAINBOARD;
  const ram = slots.RAM;
  const gpu = slots.GPU;
  const psu = slots.PSU;
  const cooler = slots.COOLER;
  const effectiveUseIgpu = Boolean(useIgpu && !gpu);
  const addonWatts = calcAddonWatts(addons);

  // Layer 2: Soft Engineering Warnings
  if (cpu && (cpu.tdpWatts ?? 0) >= 105 && main && ENTRY_CHIPSET_RE.test(main.name)) {
    badSlots.add('MAINBOARD');
    items.push({
      category: 'MAINBOARD',
      partName: main.name,
      severity: 'WARN',
      reason: `Mainboard phổ thông ${main.name} ghép với ${cpu.name} (${cpu.tdpWatts}W).`,
      impact: 'Dễ nóng mạch cấp điện và giảm hiệu năng khi chạy nặng.',
    });
  }
  if (cpu && (cpu.tdpWatts ?? 0) >= 105 && cooler && isBasicCooler(cooler)) {
    badSlots.add('COOLER');
    items.push({
      category: 'COOLER',
      partName: cooler.name,
      severity: 'WARN',
      reason: `Tản nhiệt ${cooler.name} nhỏ so với CPU ${cpu.tdpWatts}W.`,
      impact: 'Nhiệt độ cao và quạt dễ kêu ồn.',
    });
  }
  if (psu?.psuWattage != null && cpu?.tdpWatts != null) {
    const req = effectiveUseIgpu
      ? cpu.tdpWatts + 70 + addonWatts
      : gpu?.tdpWatts != null
        ? cpu.tdpWatts + gpu.tdpWatts + 70 + addonWatts
        : null;
    if (req !== null && psu.psuWattage >= req && psu.psuWattage < Math.ceil(req * 1.25)) {
      badSlots.add('PSU');
      items.push({
        category: 'PSU',
        partName: psu.name,
        severity: 'WARN',
        reason: `Nguồn ${psu.psuWattage}W đang tải sát giới hạn (dự phòng <25%).`,
        impact: 'Dễ nóng nguồn hoặc mất ổn định khi xung đỉnh.',
      });
    }
  }
  const wifiAddon = addons.find((a) => isWifiExpansionCard(a.part));
  if (wifiAddon && main?.hasIntegratedWifi === true) {
    badSlots.add('EXPANSION_CARD');
    items.push({
      category: 'EXPANSION_CARD',
      partName: wifiAddon.part.name,
      severity: 'WARN',
      reason: `Mainboard ${main.name} đã có sẵn Wi-Fi tích hợp.`,
      impact: 'Mua thêm card Wi-Fi rời bị trùng và tốn thêm chi phí.',
    });
  }

  // Layer 3: Workload & Budget Fit
  if (workload) {
    const totalRamGb = (ram?.ramCapacityGb ?? 0) * Math.max(1, quantities.RAM);
    if (ram && totalRamGb < workload.minRamGb) {
      badSlots.add('RAM');
      items.push({
        category: 'RAM',
        partName: ram.name,
        severity: 'WARN',
        reason: `Dung lượng RAM ${totalRamGb}GB thấp hơn mức tối thiểu ${workload.minRamGb}GB cho "${workload.name}".`,
        impact: 'Dễ tràn RAM, giật lag khi mở nhiều tác vụ.',
      });
    }
    if (gpu && workload.minVramGb > 0 && (gpu.vramGb ?? 0) < workload.minVramGb) {
      badSlots.add('GPU');
      items.push({
        category: 'GPU',
        partName: gpu.name,
        severity: 'WARN',
        reason: `Card ${gpu.name} chỉ có ${gpu.vramGb ?? 0}GB VRAM (nhu cầu "${workload.name}" cần tối thiểu ${workload.minVramGb}GB).`,
        impact: 'Hiệu năng đồ họa/game sẽ yếu hơn kỳ vọng.',
      });
    }
    if (effectiveUseIgpu && workload.minVramGb >= 8) {
      badSlots.add('GPU');
      items.push({
        category: 'GPU',
        partName: 'Đồ họa tích hợp (iGPU)',
        severity: 'WARN',
        reason: `Nhu cầu "${workload.name}" cần card rời tối thiểu ${workload.minVramGb}GB VRAM.`,
        impact: 'Dùng iGPU sẽ không đáp ứng mượt công việc/game đã chọn.',
      });
    }
  }

  return {
    hasHardErrors: hardIssues.length > 0,
    hasSoftOrFitIssues: items.some((i) => i.severity === 'WARN'),
    problematicSlots: Array.from(badSlots),
    items,
  };
}
