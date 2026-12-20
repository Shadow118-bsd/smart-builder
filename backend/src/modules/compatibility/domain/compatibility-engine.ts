import { sumAddonsWatts } from '../../../shared/utils/addon-power.js';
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
            message: `CPU (${slots.cpu.socket}) không tương thích với MAINBOARD (${slots.mainboard.socket}).`,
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
            message: `RAM (${slots.ram.ramType}) không tương thích với MAINBOARD (${slots.mainboard.ramType}).`,
          });
        }
        if (slots.ram.ramSticks > slots.mainboard.ramSlots) {
          issues.push({
            ruleId: 'R2',
            severity: 'ERROR',
            message: `RAM vượt quá số khe của MAINBOARD (${slots.ram.ramSticks}/${slots.mainboard.ramSlots} khe).`,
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
            message: `MAINBOARD (${slots.mainboard.formFactor}) không vừa VỎ MÁY.`,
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
          message: 'CPU không có đồ họa tích hợp (iGPU), cần gắn GPU rời hoặc đổi CPU.',
        });
      }
      if (slots.cpu && slots.psu) {
        if (slots.cpu.hasIntegratedGpu == null) {
          hasUnverifiedRule = true;
        } else if (slots.psu.psuWattage !== null && slots.cpu.tdpWatts !== null) {
          checkedRules.push('R4');
          const requiredWattage = slots.cpu.tdpWatts + baseWatts;
          if (slots.psu.psuWattage < requiredWattage) {
            issues.push({
              ruleId: 'R4',
              severity: 'ERROR',
              message: `NGUỒN (${slots.psu.psuWattage}W) không đủ tải hệ thống (cần ${requiredWattage}W).`,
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
          issues.push({
            ruleId: 'R4',
            severity: 'ERROR',
            message: `NGUỒN (${slots.psu.psuWattage}W) không đủ tải hệ thống (cần ${requiredWattage}W).`,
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
              message: 'NGUỒN thiếu đầu cấp nguồn cho CPU (EPS 8-pin).',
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
            message: 'NGUỒN thiếu đầu cấp nguồn cho CPU (EPS 8-pin).',
          });
        }
        if (slots.gpu.has12vhpwr) {
          if (!slots.psu.has12vhpwr && slots.psu.pcie8PinCount < 2) {
            issues.push({
              ruleId: 'R5',
              severity: 'ERROR',
              message: 'NGUỒN thiếu đầu cấp nguồn cho GPU (12VHPWR hoặc 2× PCIe 8-pin).',
            });
          }
        } else if (slots.psu.pcie8PinCount < slots.gpu.pcie8PinCount) {
          issues.push({
            ruleId: 'R5',
            severity: 'ERROR',
            message: `NGUỒN thiếu đầu cấp nguồn cho GPU (${slots.psu.pcie8PinCount}/${slots.gpu.pcie8PinCount} PCIe 8-pin).`,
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
          issues.push({
            ruleId: 'R6',
            severity: 'ERROR',
            message: `GPU (${slots.gpu.gpuLengthMm}mm) không vừa VỎ MÁY (tối đa ${slots.casePart.maxGpuLengthMm}mm).`,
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
          message: `TẢN NHIỆT không tương thích với CPU (${slots.cpu.socket}).`,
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
            message: `TẢN NHIỆT nước (${slots.cooler.radiatorSizeMm}mm) không vừa VỎ MÁY.`,
          });
        }
      } else if (
        !isAio &&
        slots.cooler.coolerHeightMm !== null &&
        slots.casePart.maxCoolerHeightMm !== null &&
        slots.cooler.coolerHeightMm > slots.casePart.maxCoolerHeightMm
      ) {
        issues.push({
          ruleId: 'R7',
          severity: 'ERROR',
          message: `TẢN NHIỆT (${slots.cooler.coolerHeightMm}mm) cao hơn VỎ MÁY (tối đa ${slots.casePart.maxCoolerHeightMm}mm).`,
        });
      }
    }

    if (slots.cooler && slots.cpu && slots.casePart && socketKnown && clearanceKnown && slots.cooler.coolerType) {
      checkedRules.push('R7');
    } else {
      hasUnverifiedRule = true;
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
          issues.push({
            ruleId: 'R8',
            severity: 'ERROR',
            message: `Ổ cứng HDD vượt quá khay chứa của VỎ MÁY (${hddQty}/${slots.casePart.driveBays35} khay).`,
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
          issues.push({
            ruleId: 'R9',
            severity: 'ERROR',
            message: `Quạt thùng máy vượt quá chỗ lắp của VỎ MÁY (${fanQty}/${slots.casePart.maxFans120mm} vị trí).`,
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
          issues.push({
            ruleId: 'R10',
            severity: 'ERROR',
            message: `Card mở rộng vượt quá khe PCIe của MAINBOARD (${expansionQty}/${slots.mainboard.availablePcieSlots} khe).`,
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
