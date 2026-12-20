import { sumAddonsWatts } from '../../../shared/utils/addon-power.js';
import type { ComponentRecord } from '../../catalog/contracts/index.js';
import type {
  BuildSlotsInput,
  CompatibilityCheckOutput,
  CompatibilityIssue,
  CompatibilityWarning,
  RuleId,
} from '../contracts/index.js';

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
            message: `CPU (${slots.cpu.socket}) không khớp socket với bo mạch chủ (${slots.mainboard.socket}).`,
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
            message: `RAM chuẩn ${slots.ram.ramType} không tương thích với bo mạch chủ hỗ trợ ${slots.mainboard.ramType}.`,
          });
        } else if (slots.ram.ramSticks > slots.mainboard.ramSlots) {
          issues.push({
            ruleId: 'R2',
            severity: 'ERROR',
            message: `Số thanh RAM (${slots.ram.ramSticks}) vượt quá số khe trên bo mạch chủ (${slots.mainboard.ramSlots}).`,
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
            message: `Vỏ máy không hỗ trợ kích cỡ bo mạch chủ ${slots.mainboard.formFactor}.`,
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
      if (slots.cpu && slots.psu) {
        if (slots.cpu.hasIntegratedGpu === false) {
          checkedRules.push('R4');
          issues.push({
            ruleId: 'R4',
            severity: 'ERROR',
            message: `CPU "${slots.cpu.name}" không tích hợp đồ họa (iGPU), cần lắp card đồ họa rời hoặc đổi CPU có iGPU.`,
          });
        } else if (slots.cpu.hasIntegratedGpu == null) {
          hasUnverifiedRule = true;
        } else if (slots.psu.psuWattage !== null && slots.cpu.tdpWatts !== null) {
          checkedRules.push('R4');
          const requiredWattage = slots.cpu.tdpWatts + baseWatts;
          if (slots.psu.psuWattage < requiredWattage) {
            issues.push({
              ruleId: 'R4',
              severity: 'ERROR',
              message: `Công suất nguồn (${slots.psu.psuWattage}W) thấp hơn mức tải yêu cầu (${requiredWattage}W).`,
            });
          }
        } else {
          hasUnverifiedRule = true;
          warnings.push({
            code: 'WARN_UNKNOWN_TDP',
            message: 'Thiếu thông số công suất TDP của CPU nên chưa xác minh được tải nguồn.',
          });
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
            message: `Công suất nguồn (${slots.psu.psuWattage}W) thấp hơn mức tải yêu cầu (${requiredWattage}W).`,
          });
        }
      } else {
        hasUnverifiedRule = true;
        warnings.push({
          code: 'WARN_UNKNOWN_TDP',
          message: 'Thiếu thông số công suất TDP của CPU hoặc GPU nên chưa xác minh được tải nguồn.',
        });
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
              message: 'Bộ nguồn thiếu đầu cắm cấp nguồn CPU EPS 8-pin.',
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
            message: 'Bộ nguồn thiếu đầu cắm cấp nguồn CPU EPS 8-pin.',
          });
        } else if (slots.gpu.has12vhpwr) {
          if (!slots.psu.has12vhpwr && slots.psu.pcie8PinCount < 2) {
            issues.push({
              ruleId: 'R5',
              severity: 'ERROR',
              message: 'Bộ nguồn không có đầu cắm 12VHPWR hoặc đủ 2 đầu PCIe 8-pin cho card đồ họa.',
            });
          }
        } else if (slots.psu.pcie8PinCount < slots.gpu.pcie8PinCount) {
          issues.push({
            ruleId: 'R5',
            severity: 'ERROR',
            message: `Bộ nguồn chỉ có ${slots.psu.pcie8PinCount} đầu PCIe 8-pin, không đủ ${slots.gpu.pcie8PinCount} đầu cho card đồ họa.`,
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
            message: `Chiều dài card đồ họa (${slots.gpu.gpuLengthMm}mm) vượt quá không gian vỏ máy (${slots.casePart.maxGpuLengthMm}mm).`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
    } else {
      hasUnverifiedRule = true;
    }

    // R7: Cooler <-> CPU Socket & Case Height / Radiator Clearance
    if (slots.cooler && slots.cpu && slots.casePart) {
      const socketKnown = Boolean(slots.cpu.socket && slots.cooler.supportedSockets.length > 0);
      const isAio = slots.cooler.coolerType === 'AIO';
      const clearanceKnown = isAio
        ? Boolean(
            slots.cooler.radiatorSizeMm !== null &&
              slots.casePart.supportedRadiatorSizesMm.length > 0,
          )
        : Boolean(
            slots.cooler.coolerHeightMm !== null && slots.casePart.maxCoolerHeightMm !== null,
          );

      if (socketKnown && clearanceKnown && slots.cooler.coolerType) {
        checkedRules.push('R7');
        if (slots.cpu.socket && !slots.cooler.supportedSockets.includes(slots.cpu.socket)) {
          issues.push({
            ruleId: 'R7',
            severity: 'ERROR',
            message: `Tản nhiệt không hỗ trợ chân cắm CPU ${slots.cpu.socket}.`,
          });
        } else if (isAio && slots.cooler.radiatorSizeMm !== null) {
          if (!slots.casePart.supportedRadiatorSizesMm.includes(slots.cooler.radiatorSizeMm)) {
            issues.push({
              ruleId: 'R7',
              severity: 'ERROR',
              message: `Vỏ máy không hỗ trợ két nước kích thước ${slots.cooler.radiatorSizeMm}mm.`,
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
            message: `Chiều cao tản nhiệt (${slots.cooler.coolerHeightMm}mm) vượt giới hạn vỏ máy (${slots.casePart.maxCoolerHeightMm}mm).`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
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
            message: `Số lượng ổ cứng HDD 3.5" (${hddQty}) vượt quá số khay chứa của vỏ máy (${slots.casePart.driveBays35}).`,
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
            message: `Số lượng quạt thùng máy (${fanQty}) vượt quá giới hạn vị trí lắp của vỏ máy (${slots.casePart.maxFans120mm}).`,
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
            message: `Số card mở rộng (${expansionQty}) vượt quá số khe PCIe trống của bo mạch chủ (${slots.mainboard.availablePcieSlots}).`,
          });
        }
      } else {
        hasUnverifiedRule = true;
      }
      const hasWifiCard = expansionAddons.some((a) =>
        (a.component.expansionType ?? a.component.name).toUpperCase().includes('WIFI'),
      );
      if (hasWifiCard && slots.mainboard?.hasIntegratedWifi) {
        warnings.push({
          code: 'WARN_REDUNDANT_WIFI',
          message: 'Bo mạch chủ đã tích hợp sẵn Wi-Fi, bạn có thể bỏ card Wi-Fi rời để tiết kiệm chi phí.',
        });
      }
    }

    // Tier 3 Peripheral soft warnings (never fail hard compatibility)
    const peripherals = slots.peripherals ?? [];
    for (const periph of peripherals) {
      if (periph.category === 'MONITOR') {
        const res = (periph.resolution ?? '').toUpperCase();
        const isHighRes = res.includes('2K') || res.includes('1440') || res.includes('4K') || res.includes('2160');
        const isHighRefresh = (periph.refreshRateHz ?? 0) >= 144;
        const effectiveGpuScore = useIgpuMode
          ? (slots.cpu?.igpuBenchmarkScore ?? 0)
          : (slots.gpu?.benchmarkScore ?? 0);
        if ((isHighRes || isHighRefresh) && (useIgpuMode || (effectiveGpuScore > 0 && effectiveGpuScore < 7500))) {
          warnings.push({
            code: 'WARN_MONITOR_RES_GPU_MISMATCH',
            message: `Màn hình "${periph.name}" có độ phân giải/tần số quét cao so với sức mạnh đồ họa hiện tại — trải nghiệm game nặng có thể không đạt hết khả năng màn hình.`,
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

    if (allParts.some((p) => p.isEstimated)) {
      warnings.push({
        code: 'WARN_ESTIMATED_BENCHMARK',
        message: 'Có linh kiện sử dụng điểm hiệu năng ước lượng theo dòng tương đương.',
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
