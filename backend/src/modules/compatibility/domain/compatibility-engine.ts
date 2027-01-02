import { sumAddonsWatts } from '../../../shared/utils/addon-power.js';
import {
  isAdequateCoolerForHighTdp,
  isEntryChipsetMainboard,
} from '../../../shared/utils/thermal-tier.js';
import type { ComponentCategory, ComponentRecord } from '../../catalog/contracts/index.js';
import type {
  BuildSlotsInput,
  CompatibilityCheckOutput,
  CompatibilityIssue,
  CompatibilityWarning,
  RuleId,
} from '../contracts/index.js';

const CATEGORY_VN_LABELS: Record<ComponentCategory, string> = {
  CPU: 'CPU',
  MAINBOARD: 'MAINBOARD',
  RAM: 'RAM',
  GPU: 'GPU',
  PSU: 'NGUỒN',
  CASE: 'VỎ MÁY',
  COOLER: 'TẢN NHIỆT',
  SSD: 'SSD',
  HDD: 'Ổ cứng HDD',
  CASE_FAN: 'Quạt thùng máy',
  EXPANSION_CARD: 'Card mở rộng',
  MONITOR: 'Màn hình',
  KEYBOARD: 'Bàn phím',
  MOUSE: 'Chuột',
  AUDIO: 'Tai nghe / Loa',
};

// Implements: BR-001, BR-002, BR-004
export class CompatibilityEngine {
  evaluate(slots: BuildSlotsInput): CompatibilityCheckOutput {
    const checkedRules: RuleId[] = [];
    const issues: CompatibilityIssue[] = [];
    const warnings: CompatibilityWarning[] = [];
    let hasUnverifiedRule = false;

    const useIgpuMode = Boolean(slots.useIgpu && !slots.gpu);
    const allCorePresent = Boolean(
      slots.cpu &&
        slots.mainboard &&
        slots.ram &&
        (useIgpuMode || slots.gpu) &&
        slots.psu &&
        slots.casePart &&
        slots.cooler &&
        slots.ssd,
    );

    if (!allCorePresent) {
      hasUnverifiedRule = true;
      warnings.push({
        code: 'WARN_INCOMPLETE_SLOTS',
        message: 'Cấu hình chưa đủ các linh kiện cốt lõi, một số tiêu chuẩn lắp ráp chưa thể kiểm tra đầy đủ.',
      });
    }

    // R1: CPU <-> Mainboard Socket
    if (slots.cpu && slots.mainboard) {
      if (slots.cpu.socket && slots.mainboard.socket) {
        checkedRules.push('R1');
        if (slots.cpu.socket !== slots.mainboard.socket) {
          issues.push({
            ruleId: 'R1',
            severity: 'ERROR',
            message: `Chân cắm CPU (${slots.cpu.socket}) không khớp khe lắp trên Mainboard (${slots.mainboard.socket}) — không thể lắp vật lý. Cách sửa: đổi Mainboard chân ${slots.cpu.socket} hoặc đổi CPU chân ${slots.mainboard.socket}.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R2: RAM <-> Mainboard Generation & Slots
    if (slots.ram && slots.mainboard) {
      if (
        slots.ram.ramType &&
        slots.ram.ramSticks !== null &&
        slots.mainboard.ramType &&
        slots.mainboard.ramSlots !== null
      ) {
        checkedRules.push('R2');
        if (slots.ram.ramType !== slots.mainboard.ramType) {
          issues.push({
            ruleId: 'R2',
            severity: 'ERROR',
            message: `RAM chuẩn ${slots.ram.ramType} khác rãnh vật lý với Mainboard (chỉ nhận ${slots.mainboard.ramType}), không cắm vào được. Cách sửa: chọn RAM ${slots.mainboard.ramType} hoặc đổi Mainboard hỗ trợ ${slots.ram.ramType}.`,
          });
        }
        if (slots.ram.ramSticks > slots.mainboard.ramSlots) {
          const extra = slots.ram.ramSticks - slots.mainboard.ramSlots;
          issues.push({
            ruleId: 'R2',
            severity: 'ERROR',
            message: `Bộ RAM có ${slots.ram.ramSticks} thanh, vượt quá ${slots.mainboard.ramSlots} khe trên Mainboard (thừa ${extra} thanh). Cách sửa: chọn bộ RAM tối đa ${slots.mainboard.ramSlots} thanh hoặc đổi Mainboard nhiều khe hơn.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R3: Mainboard <-> Case Form Factor
    if (slots.mainboard && slots.casePart) {
      if (slots.mainboard.formFactor && slots.casePart.supportedFormFactors.length > 0) {
        checkedRules.push('R3');
        if (!slots.casePart.supportedFormFactors.includes(slots.mainboard.formFactor)) {
          issues.push({
            ruleId: 'R3',
            severity: 'ERROR',
            message: `Mainboard cỡ ${slots.mainboard.formFactor} không vừa khung Vỏ máy (chỉ hỗ trợ ${slots.casePart.supportedFormFactors.join('/')}). Cách sửa: đổi vỏ máy hỗ trợ ${slots.mainboard.formFactor} hoặc chọn Mainboard cỡ ${slots.casePart.supportedFormFactors[0]}.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R4: include the retained internal expansion load in both graphics modes.
    const baseWatts = 70 + sumAddonsWatts(slots.addons);
    if (useIgpuMode) {
      if (slots.cpu?.hasIntegratedGpu === false) {
        issues.push({
          ruleId: 'R4',
          severity: 'ERROR',
          message: `CPU ${slots.cpu.name} không có đồ họa tích hợp (iGPU) nên lắp vào sẽ không xuất hình lên màn hình. Cách sửa: tắt "Dùng iGPU" để gắn thêm card đồ họa rời, hoặc đổi sang CPU có iGPU.`,
        });
      }
      if (slots.cpu && slots.psu) {
        if (slots.cpu.hasIntegratedGpu == null) {
          hasUnverifiedRule = true;
        } else if (slots.psu.psuWattage !== null && slots.cpu.tdpWatts !== null) {
          checkedRules.push('R4');
          const requiredWattage = slots.cpu.tdpWatts + baseWatts;
          if (slots.psu.psuWattage < requiredWattage) {
            const deficit = requiredWattage - slots.psu.psuWattage;
            const recommendedW = Math.ceil((requiredWattage * 1.2) / 50) * 50;
            issues.push({
              ruleId: 'R4',
              severity: 'ERROR',
              message: `Nguồn ${slots.psu.psuWattage}W không đủ điện cho toàn bộ máy (cần tối thiểu ${requiredWattage}W, thiếu ${deficit}W) — dễ sập nguồn khi tải nặng. Cách sửa: chọn nguồn từ ${recommendedW}W trở lên.`,
            });
          } else if (slots.psu.psuWattage < Math.ceil(requiredWattage * 1.25)) {
            const loadPct = Math.round((requiredWattage / slots.psu.psuWattage) * 100);
            const recommendedW = Math.ceil((requiredWattage * 1.25) / 50) * 50;
            warnings.push({
              code: 'WARN_PSU_HEADROOM_LOW',
              message: `Nguồn ${slots.psu.psuWattage}W đang tải ~${loadPct}% (chưa đạt biên an toàn 1.25× cho xung đỉnh GPU/CPU; nên dùng nguồn từ ${recommendedW}W trở lên).`,
            });
          }
        } else {
          hasUnverifiedRule = true;
          if (slots.cpu.tdpWatts === null) {
            warnings.push({
              code: 'WARN_UNKNOWN_TDP',
              message: 'Thiếu công suất TDP của CPU nên chưa kiểm tra được tải NGUỒN.',
            });
          }
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else if (slots.psu && slots.cpu && slots.gpu) {
      if (
        slots.psu.psuWattage !== null &&
        slots.cpu.tdpWatts !== null &&
        slots.gpu.tdpWatts !== null
      ) {
        checkedRules.push('R4');
        const requiredWattage = slots.cpu.tdpWatts + slots.gpu.tdpWatts + baseWatts;
        if (slots.psu.psuWattage < requiredWattage) {
          const deficit = requiredWattage - slots.psu.psuWattage;
          const recommendedW = Math.ceil((requiredWattage * 1.2) / 50) * 50;
          issues.push({
            ruleId: 'R4',
            severity: 'ERROR',
            message: `Nguồn ${slots.psu.psuWattage}W không đủ điện cho toàn bộ máy (cần tối thiểu ${requiredWattage}W, thiếu ${deficit}W) — dễ sập nguồn khi tải nặng. Cách sửa: chọn nguồn từ ${recommendedW}W trở lên.`,
          });
        } else if (slots.psu.psuWattage < Math.ceil(requiredWattage * 1.25)) {
          const loadPct = Math.round((requiredWattage / slots.psu.psuWattage) * 100);
          const recommendedW = Math.ceil((requiredWattage * 1.25) / 50) * 50;
          warnings.push({
            code: 'WARN_PSU_HEADROOM_LOW',
            message: `Nguồn ${slots.psu.psuWattage}W đang tải ~${loadPct}% (chưa đạt biên an toàn 1.25× cho xung đỉnh GPU/CPU; nên dùng nguồn từ ${recommendedW}W trở lên).`,
          });
        }
      } else {
        hasUnverifiedRule = true;
        if (slots.cpu.tdpWatts === null || slots.gpu.tdpWatts === null) {
          warnings.push({
            code: 'WARN_UNKNOWN_TDP',
            message: 'Thiếu công suất TDP của CPU hoặc GPU nên chưa kiểm tra được tải NGUỒN.',
          });
        }
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R5: PSU <-> PCIe / EPS Connectors (PCIe exempted when useIgpuMode)
    if (useIgpuMode) {
      if (slots.psu && slots.cpu) {
        if (slots.psu.eps8PinCount !== null) {
          checkedRules.push('R5');
          if (slots.psu.eps8PinCount < 1) {
            issues.push({
              ruleId: 'R5',
              severity: 'ERROR',
              message: 'Nguồn thiếu dây cấp điện riêng cho CPU (đầu EPS 8-pin) nên không thể khởi động máy. Cách sửa: đổi bộ nguồn có sẵn đầu EPS 8-pin.',
            });
          }
        } else {
          hasUnverifiedRule = true;
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else if (slots.psu && slots.gpu && slots.cpu) {
      if (
        slots.psu.eps8PinCount !== null &&
        slots.psu.pcie8PinCount !== null &&
        slots.psu.has12vhpwr !== null &&
        slots.gpu.pcie8PinCount !== null &&
        slots.gpu.has12vhpwr !== null
      ) {
        checkedRules.push('R5');
        if (slots.psu.eps8PinCount < 1) {
          issues.push({
            ruleId: 'R5',
            severity: 'ERROR',
            message: 'Nguồn thiếu dây cấp điện riêng cho CPU (đầu EPS 8-pin) nên không thể khởi động máy. Cách sửa: đổi bộ nguồn có sẵn đầu EPS 8-pin.',
          });
        }
        if (slots.gpu.has12vhpwr) {
          const requiredPcie8 = Math.max(2, slots.gpu.pcie8PinCount);
          if (!slots.psu.has12vhpwr && slots.psu.pcie8PinCount < requiredPcie8) {
            issues.push({
              ruleId: 'R5',
              severity: 'ERROR',
              message: `Nguồn thiếu dây cấp điện riêng cho card đồ họa (cần đầu 12VHPWR hoặc tối thiểu ${requiredPcie8} dây PCIe 8-pin, nguồn hiện chỉ có ${slots.psu.pcie8PinCount} dây). Cách sửa: đổi bộ nguồn chuẩn ATX 3.0 có đầu 12VHPWR hoặc có đủ ${requiredPcie8} dây PCIe 8-pin.`,
            });
          }
        } else if (slots.psu.pcie8PinCount < slots.gpu.pcie8PinCount) {
          const missing = slots.gpu.pcie8PinCount - slots.psu.pcie8PinCount;
          issues.push({
            ruleId: 'R5',
            severity: 'ERROR',
            message: `Nguồn chỉ có ${slots.psu.pcie8PinCount} dây PCIe 8-pin, thiếu ${missing} dây cho card đồ họa (cần ${slots.gpu.pcie8PinCount} dây). Cách sửa: đổi nguồn có từ ${slots.gpu.pcie8PinCount} đầu PCIe 8-pin trở lên.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R6: GPU <-> Case Length Clearance (exempted when useIgpuMode)
    if (useIgpuMode) {
      if (slots.casePart) {
        checkedRules.push('R6');
      } else {
        hasUnverifiedRule = true;
      }
    } else if (slots.gpu && slots.casePart) {
      if (slots.gpu.gpuLengthMm !== null && slots.casePart.maxGpuLengthMm !== null) {
        checkedRules.push('R6');
        if (slots.gpu.gpuLengthMm > slots.casePart.maxGpuLengthMm) {
          const overMm = slots.gpu.gpuLengthMm - slots.casePart.maxGpuLengthMm;
          issues.push({
            ruleId: 'R6',
            severity: 'ERROR',
            message: `Card đồ họa dài ${slots.gpu.gpuLengthMm}mm, dài hơn khoang vỏ ${overMm}mm (vỏ chỉ vừa tối đa ${slots.casePart.maxGpuLengthMm}mm) nên không lắp lọt. Cách sửa: đổi vỏ máy rộng hơn hoặc chọn card ngắn hơn.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R7: Cooler <-> CPU Socket & Case Height / Radiator Clearance
    const isAio = slots.cooler?.coolerType === 'AIO';
    const socketKnown = Boolean(
      slots.cpu?.socket && slots.cooler && slots.cooler.supportedSockets.length > 0,
    );
    const clearanceKnown = Boolean(
      slots.cooler &&
        slots.casePart &&
        slots.cooler.coolerType &&
        (isAio
          ? slots.cooler.radiatorSizeMm !== null &&
            slots.casePart.supportedRadiatorSizesMm.length > 0
          : slots.cooler.coolerHeightMm !== null && slots.casePart.maxCoolerHeightMm !== null),
    );

    if (slots.cooler && slots.cpu && socketKnown && slots.cpu.socket) {
      if (!slots.cooler.supportedSockets.includes(slots.cpu.socket)) {
        issues.push({
          ruleId: 'R7',
          severity: 'ERROR',
          message: `Bộ ngàm của Tản nhiệt không hỗ trợ chân CPU ${slots.cpu.socket}, không thể lắp cố định. Cách sửa: chọn tản nhiệt hỗ trợ chân ${slots.cpu.socket}.`,
        });
      }
    }

    if (slots.cooler && slots.casePart && slots.cooler.coolerType) {
      if (
        isAio &&
        slots.cooler.radiatorSizeMm !== null &&
        slots.casePart.supportedRadiatorSizesMm.length > 0
      ) {
        if (!slots.casePart.supportedRadiatorSizesMm.includes(slots.cooler.radiatorSizeMm)) {
          issues.push({
            ruleId: 'R7',
            severity: 'ERROR',
            message: `Két nước tản nhiệt cỡ ${slots.cooler.radiatorSizeMm}mm không vừa vị trí lắp của Vỏ máy (hỗ trợ ${slots.casePart.supportedRadiatorSizesMm.map((s) => `${s}mm`).join('/')}). Cách sửa: đổi két nước đúng cỡ hoặc chọn vỏ máy lớn hơn.`,
          });
        }
      } else if (
        !isAio &&
        slots.cooler.coolerHeightMm !== null &&
        slots.casePart.maxCoolerHeightMm !== null &&
        slots.cooler.coolerHeightMm > slots.casePart.maxCoolerHeightMm
      ) {
        const overMm = slots.cooler.coolerHeightMm - slots.casePart.maxCoolerHeightMm;
        issues.push({
          ruleId: 'R7',
          severity: 'ERROR',
          message: `Tản nhiệt cao ${slots.cooler.coolerHeightMm}mm, vượt quá nắp hông vỏ ${overMm}mm (tối đa ${slots.casePart.maxCoolerHeightMm}mm) nên không đóng được nắp. Cách sửa: chọn tản thấp hơn hoặc đổi vỏ rộng hơn.`,
        });
      }
    }

    if (slots.cooler && slots.cpu && slots.casePart && socketKnown && clearanceKnown && slots.cooler.coolerType) {
      checkedRules.push('R7');
    } else {
      hasUnverifiedRule = true;
    }

    // Real-world VRM & Thermal advisories (non-blocking warnings, penalize ScoringEngine sBalance)
    if (
      slots.cpu &&
      (slots.cpu.tdpWatts ?? 0) >= 105 &&
      slots.mainboard &&
      isEntryChipsetMainboard(slots.mainboard.name)
    ) {
      warnings.push({
        code: 'WARN_VRM_CPU_MISMATCH',
        message: `CPU công suất cao (${slots.cpu.name}, ${slots.cpu.tdpWatts}W) ghép với Mainboard dòng phổ thông (${slots.mainboard.name}) dễ nóng mạch nguồn VRM và giảm hiệu năng khi tải nặng. Khuyên dùng Mainboard dòng B/X/Z có tản VRM.`,
      });
    }
    if (
      slots.cpu &&
      (slots.cpu.tdpWatts ?? 0) >= 105 &&
      slots.cooler &&
      slots.cooler.coolerType &&
      !isAdequateCoolerForHighTdp(slots.cooler)
    ) {
      warnings.push({
        code: 'WARN_COOLER_TDP_MISMATCH',
        message: `Tản nhiệt khí đơn (${slots.cooler.name}) hơi yếu so với CPU tỏa nhiệt cao (${slots.cpu.name}, ${slots.cpu.tdpWatts}W) — chạy nặng dễ nóng trên 90°C. Khuyên dùng tản khí tháp đôi hoặc tản nước AIO.`,
      });
    }

    // R8–R10: Tier 2 Internal Expansion rules (checked when addons are present)
    const addons = slots.addons ?? [];
    const hddQty = addons
      .filter((a) => a.component.category === 'HDD')
      .reduce((sum, a) => sum + Math.max(1, a.quantity), 0);
    if (hddQty > 0) {
      if (slots.casePart && slots.casePart.driveBays35 != null) {
        checkedRules.push('R8');
        if (hddQty > slots.casePart.driveBays35) {
          const extra = hddQty - slots.casePart.driveBays35;
          issues.push({
            ruleId: 'R8',
            severity: 'ERROR',
            message: `Đang chọn ${hddQty} ổ cứng HDD nhưng vỏ máy chỉ có ${slots.casePart.driveBays35} khay gắn (thừa ${extra} ổ). Cách sửa: giảm còn tối đa ${slots.casePart.driveBays35} ổ hoặc đổi vỏ nhiều khay hơn.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    }

    const fanQty = addons
      .filter((a) => a.component.category === 'CASE_FAN')
      .reduce((sum, a) => sum + Math.max(1, a.quantity), 0);
    if (fanQty > 0) {
      if (slots.casePart && slots.casePart.maxFans120mm != null) {
        checkedRules.push('R9');
        if (fanQty > slots.casePart.maxFans120mm) {
          const extra = fanQty - slots.casePart.maxFans120mm;
          issues.push({
            ruleId: 'R9',
            severity: 'ERROR',
            message: `Đang chọn ${fanQty} quạt thùng máy nhưng vỏ chỉ có ${slots.casePart.maxFans120mm} vị trí lắp (thừa ${extra} quạt). Cách sửa: giảm số quạt về tối đa ${slots.casePart.maxFans120mm} hoặc đổi vỏ rộng hơn.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    }

    const expansionAddons = addons.filter((a) => a.component.category === 'EXPANSION_CARD');
    const expansionQty = expansionAddons.reduce((sum, a) => sum + Math.max(1, a.quantity), 0);
    if (expansionQty > 0) {
      if (slots.mainboard && slots.mainboard.availablePcieSlots != null) {
        checkedRules.push('R10');
        if (expansionQty > slots.mainboard.availablePcieSlots) {
          const extra = expansionQty - slots.mainboard.availablePcieSlots;
          issues.push({
            ruleId: 'R10',
            severity: 'ERROR',
            message: `Đang chọn ${expansionQty} card mở rộng nhưng Mainboard chỉ còn ${slots.mainboard.availablePcieSlots} khe PCIe trống (thừa ${extra} card). Cách sửa: bỏ bớt card mở rộng hoặc đổi Mainboard có nhiều khe hơn.`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
      const hasWifiCard = expansionAddons.some((a) =>
        /WI-?FI/i.test(`${a.component.expansionType ?? ''} ${a.component.name}`),
      );
      if (hasWifiCard && slots.mainboard?.hasIntegratedWifi) {
        warnings.push({
          code: 'WARN_REDUNDANT_WIFI',
          message: 'MAINBOARD đã tích hợp sẵn Wi-Fi, không cần thêm Card mở rộng Wi-Fi.',
        });
      }
    }

    // Tier 3 Peripheral soft warnings (never fail hard compatibility)
    const peripherals = slots.peripherals ?? [];
    for (const periph of peripherals) {
      if (periph.category === 'MONITOR') {
        const res = (periph.resolution ?? '').toUpperCase();
        const isHighRes =
          res.includes('2K') ||
          res.includes('1440') ||
          res.includes('QHD') ||
          res.includes('4K') ||
          res.includes('2160') ||
          res.includes('UHD');
        const isHighRefresh = (periph.refreshRateHz ?? 0) >= 144;
        const effectiveGpuScore = useIgpuMode
          ? (slots.cpu?.igpuBenchmarkScore ?? 0)
          : (slots.gpu?.benchmarkScore ?? 0);
        if ((isHighRes || isHighRefresh) && (useIgpuMode || (effectiveGpuScore > 0 && effectiveGpuScore < 7500))) {
          warnings.push({
            code: 'WARN_MONITOR_RES_GPU_MISMATCH',
            message: 'Màn hình độ phân giải/tần số quét cao so với GPU hiện tại.',
          });
        }
      }
    }

    // Estimated benchmark warnings
    const allParts = [
      slots.cpu,
      slots.mainboard,
      slots.ram,
      slots.gpu,
      slots.psu,
      slots.casePart,
      slots.cooler,
      slots.ssd,
      ...addons.map((a) => a.component),
      ...peripherals,
    ].filter((p): p is ComponentRecord => Boolean(p));

    const estimatedParts = allParts.filter((p) => p.isEstimated);
    if (estimatedParts.length > 0) {
      const slotLabels = Array.from(
        new Set(estimatedParts.map((p) => CATEGORY_VN_LABELS[p.category])),
      );
      warnings.push({
        code: 'WARN_ESTIMATED_BENCHMARK',
        message: `${slotLabels.join(', ')} đang dùng điểm hiệu năng ước lượng.`,
      });
    }

    return {
      isCompatible: issues.length === 0,
      verificationStatus: hasUnverifiedRule || checkedRules.length < 7 ? 'PARTIAL' : 'VERIFIED',
      checkedRules,
      issues,
      warnings,
    };
  }
}
