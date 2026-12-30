// Pure Domain Service (0% Prisma / Express imports)
import type {
  ComponentCategory,
  ComponentRecord,
  WorkloadRecord,
} from '../../catalog/contracts/index.js';
import {
  isAdequateCoolerForHighTdp,
  isEntryChipsetMainboard,
} from '../../../shared/utils/thermal-tier.js';
import { CompatibilityEngine } from '../../compatibility/index.js';
import type { AuditFactSheetDto, AuditFindingDto, RequirementState } from '../contracts/index.js';

export interface AdvisoryAuditInput {
  mentionedParts: ComponentRecord[];
  state: RequirementState;
  workload: WorkloadRecord;
  activeComponents: ComponentRecord[];
  budgetVnd: number;
}

export class AdvisoryAuditService {
  constructor(private readonly compatibility = new CompatibilityEngine()) {}

  audit(input: AdvisoryAuditInput): AuditFactSheetDto {
    const { mentionedParts, state, workload, activeComponents, budgetVnd } = input;
    const findings: AuditFindingDto[] = [];

    // Group mentioned core/expansion/peripheral parts (latest mention wins if same category)
    const coreByCat: Partial<Record<ComponentCategory, ComponentRecord>> = {};
    for (const part of mentionedParts) {
      coreByCat[part.category] = part;
    }

    const cpu = coreByCat.CPU;
    const mainboard = coreByCat.MAINBOARD;
    const ram = coreByCat.RAM;
    const gpu = coreByCat.GPU;
    const psu = coreByCat.PSU;
    const casePart = coreByCat.CASE;
    const cooler = coreByCat.COOLER;
    const ssd = coreByCat.SSD;
    const monitor = coreByCat.MONITOR;
    const expansionCard = coreByCat.EXPANSION_CARD;

    // Layer 1: Hard compatibility conflicts (R1–R10) among mentioned parts
    const evalResult = this.compatibility.evaluate({
      cpu,
      mainboard,
      ram,
      gpu,
      psu,
      casePart,
      cooler,
      ssd,
      useIgpu: Boolean(state.useIgpu && !gpu),
      addons: expansionCard ? [{ component: expansionCard, quantity: 1 }] : [],
      peripherals: monitor ? [monitor] : [],
    });

    const hardConflictCats = new Set<ComponentCategory>();
    for (const issue of evalResult.issues) {
      const targetPart =
        (issue.ruleId === 'R1' ? mainboard ?? cpu : undefined) ??
        (issue.ruleId === 'R2' ? ram ?? mainboard : undefined) ??
        (issue.ruleId === 'R3' ? casePart ?? mainboard : undefined) ??
        (issue.ruleId === 'R4' || issue.ruleId === 'R5' ? psu ?? gpu ?? cpu : undefined) ??
        (issue.ruleId === 'R6' ? casePart ?? gpu : undefined) ??
        (issue.ruleId === 'R7' ? cooler ?? casePart : undefined) ??
        mentionedParts[0];

      if (targetPart) {
        if (issue.ruleId === 'R1' && mainboard) hardConflictCats.add('MAINBOARD');
        if (issue.ruleId === 'R2' && ram) hardConflictCats.add('RAM');
        if (issue.ruleId === 'R3' && casePart) hardConflictCats.add('CASE');
        if ((issue.ruleId === 'R4' || issue.ruleId === 'R5') && psu) hardConflictCats.add('PSU');
        if (issue.ruleId === 'R6' && casePart) hardConflictCats.add('CASE');
        if (issue.ruleId === 'R7' && cooler) hardConflictCats.add('COOLER');

        findings.push({
          componentId: targetPart.id,
          componentName: targetPart.name,
          category: targetPart.category,
          severity: 'ERROR',
          code: `HARD_${issue.ruleId}`,
          reason: issue.message,
          recommendation: `Không thể lắp chung vật lý — cần đổi ${targetPart.name} hoặc linh kiện đối ứng cho khớp chuẩn.`,
        });
      }
    }

    // Layer 1b: Check platform RAM feasibility for mentioned Mainboard vs workload.minRamGb
    if (mainboard && mainboard.ramType && mainboard.ramSlots != null) {
      const hasFeasibleRam = activeComponents.some(
        (c) =>
          c.isActive &&
          c.stockQuantity > 0 &&
          c.category === 'RAM' &&
          c.ramType === mainboard.ramType &&
          (c.ramSticks ?? 99) <= mainboard.ramSlots! &&
          (c.ramCapacityGb ?? 0) >= workload.minRamGb,
      );
      if (!hasFeasibleRam) {
        hardConflictCats.add('MAINBOARD');
        findings.push({
          componentId: mainboard.id,
          componentName: mainboard.name,
          category: 'MAINBOARD',
          severity: 'ERROR',
          code: 'HARD_RAM_PLATFORM_UNAVAILABLE',
          reason: `Bo mạch ${mainboard.name} (${mainboard.ramType}, ${mainboard.ramSlots} khe) hiện không có bộ RAM nào trong kho đủ ${workload.minRamGb}GB cho "${workload.name}".`,
          recommendation: `Cần đổi sang bo mạch chuẩn RAM có sẵn bộ ${workload.minRamGb}GB+ trong kho.`,
        });
      }
    }

    // Layer 2: Soft engineering warnings (VRM, Cooler TDP, PSU headroom, Redundant Wi-Fi, GPU–Monitor)
    if (
      cpu &&
      (cpu.tdpWatts ?? 0) >= 105 &&
      mainboard &&
      isEntryChipsetMainboard(mainboard.name)
    ) {
      findings.push({
        componentId: mainboard.id,
        componentName: mainboard.name,
        category: 'MAINBOARD',
        severity: 'WARN',
        code: 'WARN_VRM_CPU_MISMATCH',
        reason: `Bo mạch ${mainboard.name} thuộc dòng phổ thông, gắn cùng ${cpu.name} (${cpu.tdpWatts}W) dễ nóng mạch cấp điện và giảm hiệu năng khi tải nặng.`,
        recommendation: 'Nên nâng lên dòng B/X/Z có tản nhiệt VRM để CPU chạy đủ sức.',
      });
    }

    if (
      cpu &&
      (cpu.tdpWatts ?? 0) >= 105 &&
      cooler &&
      !isAdequateCoolerForHighTdp(cooler)
    ) {
      findings.push({
        componentId: cooler.id,
        componentName: cooler.name,
        category: 'COOLER',
        severity: 'WARN',
        code: 'WARN_COOLER_TDP_MISMATCH',
        reason: `Tản nhiệt ${cooler.name} khá nhỏ so với mức nhiệt của ${cpu.name} (${cpu.tdpWatts}W), quạt dễ kêu to và máy nóng.`,
        recommendation: 'Nên dùng tản tháp đôi hoặc tản nước AIO 240mm+ để chạy mát và êm hơn.',
      });
    }

    if (
      mainboard?.hasIntegratedWifi === true &&
      expansionCard &&
      /wi-?fi/i.test(`${expansionCard.expansionType ?? ''} ${expansionCard.name}`)
    ) {
      findings.push({
        componentId: expansionCard.id,
        componentName: expansionCard.name,
        category: 'EXPANSION_CARD',
        severity: 'WARN',
        code: 'WARN_REDUNDANT_WIFI',
        reason: `Bo mạch ${mainboard.name} đã có sẵn Wi-Fi tích hợp, mua thêm ${expansionCard.name} sẽ bị trùng và lãng phí ${expansionCard.priceVnd.toLocaleString('vi-VN')} ₫.`,
        recommendation: 'Có thể bỏ card Wi-Fi rời để tiết kiệm chi phí.',
      });
    }

    if (gpu && monitor) {
      const res = (monitor.resolution ?? '').toUpperCase();
      const hz = monitor.refreshRateHz ?? 60;
      const isFhd60 = !res.includes('2K') && !res.includes('4K') && hz <= 75;
      if ((gpu.vramGb ?? 0) >= 12 && gpu.priceVnd >= 14_000_000 && isFhd60) {
        findings.push({
          componentId: monitor.id,
          componentName: monitor.name,
          category: 'MONITOR',
          severity: 'WARN',
          code: 'WARN_MONITOR_GPU_MISMATCH',
          reason: `Card đồ họa ${gpu.name} rất mạnh nhưng màn ${monitor.name} chỉ ${monitor.resolution ?? 'FHD'} ${hz}Hz, chưa khai thác hết độ nét và độ mượt của máy.`,
          recommendation: 'Nên ghép màn hình 2K 144Hz+ hoặc chuẩn màu IPS để xứng tầm card.',
        });
      }
    }

    // Layer 3: Workload & Experience & Budget Fit
    if (gpu && workload.minVramGb > 0 && (gpu.vramGb ?? 0) < workload.minVramGb) {
      findings.push({
        componentId: gpu.id,
        componentName: gpu.name,
        category: 'GPU',
        severity: 'WARN',
        code: 'WARN_VRAM_BELOW_WORKLOAD',
        reason: `Card ${gpu.name} chỉ có ${gpu.vramGb ?? 0}GB VRAM, thấp hơn mức khuyến nghị ${workload.minVramGb}GB cho "${workload.name}" nên dễ giật hoặc tràn bộ nhớ khi làm việc nặng.`,
        recommendation: `Nên ưu tiên card có từ ${workload.minVramGb}GB VRAM trở lên.`,
      });
    }

    if (ram && (ram.ramCapacityGb ?? 0) < workload.minRamGb) {
      findings.push({
        componentId: ram.id,
        componentName: ram.name,
        category: 'RAM',
        severity: 'WARN',
        code: 'WARN_RAM_BELOW_WORKLOAD',
        reason: `Bộ RAM ${ram.name} (${ram.ramCapacityGb ?? 0}GB) thấp hơn mức tối thiểu ${workload.minRamGb}GB cho "${workload.name}", dễ đầy RAM khi mở nhiều ứng dụng.`,
        recommendation: `Nên nâng lên tối thiểu ${workload.minRamGb}GB RAM.`,
      });
    }

    if (gpu && workload.id === 'office_igpu' && gpu.priceVnd >= 8_000_000) {
      findings.push({
        componentId: gpu.id,
        componentName: gpu.name,
        category: 'GPU',
        severity: 'WARN',
        code: 'WARN_GPU_OVERKILL_OFFICE',
        reason: `Với nhu cầu văn phòng & học tập, card rời ${gpu.name} (${gpu.priceVnd.toLocaleString('vi-VN')} ₫) dư thừa rất nhiều sức mạnh và tốn điện hơn cần thiết.`,
        recommendation: 'Có thể dùng đồ họa tích hợp sẵn trên CPU để tiết kiệm lớn.',
      });
    }

    if (
      state.experienceFilters?.preferQuiet &&
      cpu &&
      (cpu.tdpWatts ?? 0) >= 125
    ) {
      findings.push({
        componentId: cpu.id,
        componentName: cpu.name,
        category: 'CPU',
        severity: 'INFO',
        code: 'INFO_THERMAL_NOISE_TRADEOFF',
        reason: `Bạn muốn máy chạy êm trong phòng ngủ nhưng ${cpu.name} có mức tiêu thụ điện khá cao (${cpu.tdpWatts}W), cần tản lớn để quạt không quay ồn.`,
        recommendation: 'Có thể cân nhắc CPU tiết kiệm điện hơn hoặc đi kèm tản tháp đôi / AIO.',
      });
    }

    // Budget feasibility estimate for keeping all mentioned parts
    const mentionedSubtotal = mentionedParts.reduce((s, p) => s + p.priceVnd, 0);
    const mentionedCats = new Set(mentionedParts.map((p) => p.category));
    const coreCats: ComponentCategory[] = gpu || !state.useIgpu
      ? ['CPU', 'MAINBOARD', 'RAM', 'GPU', 'PSU', 'CASE', 'COOLER', 'SSD']
      : ['CPU', 'MAINBOARD', 'RAM', 'PSU', 'CASE', 'COOLER', 'SSD'];

    let minRemainingCost = 0;
    for (const cat of coreCats) {
      if (mentionedCats.has(cat)) continue;
      const pool = activeComponents
        .filter((c) => c.category === cat && c.isActive && c.stockQuantity > 0 && c.priceVnd > 0)
        .sort((a, b) => a.priceVnd - b.priceVnd);
      if (pool[0]) minRemainingCost += pool[0].priceVnd;
    }
    const estimatedKeepTotal = mentionedSubtotal + minRemainingCost;
    const budgetGap = estimatedKeepTotal - budgetVnd;

    if (budgetGap > 0) {
      findings.push({
        componentId: mentionedParts[0]!.id,
        componentName: mentionedParts.map((p) => p.name).join(' + '),
        category: mentionedParts[0]!.category,
        severity: 'WARN',
        code: 'WARN_BUDGET_OVERFLOW',
        reason: `Chỉ riêng các món bạn nhắc (${(mentionedSubtotal / 1_000_000).toFixed(1)} triệu) cộng phần linh kiện còn thiếu tối thiểu cần khoảng ${(estimatedKeepTotal / 1_000_000).toFixed(1)} triệu — vượt ngân sách ${(budgetGap / 1_000_000).toFixed(1)} triệu.`,
        recommendation: `Cần tăng ngân sách thêm khoảng ${budgetGap.toLocaleString('vi-VN')} ₫ nếu muốn giữ nguyên, hoặc đổi sang phương án cân đối đúng ngân sách.`,
      });
    }

    // Build compatible mention pin map (drop hard-conflicting duplicate slots cleanly)
    const compatibleMentionSlots: Partial<Record<ComponentCategory, string>> = {};
    for (const part of mentionedParts) {
      if (!hardConflictCats.has(part.category)) {
        compatibleMentionSlots[part.category] = part.id;
      }
    }

    const hasHardConflict = evalResult.issues.length > 0 || hardConflictCats.size > 0;

    return {
      workloadId: workload.id,
      workloadName: workload.name,
      budgetVnd,
      mentionedParts: mentionedParts.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        priceVnd: p.priceVnd,
      })),
      findings,
      compatibleMentionSlots,
      keepMentionsEstimatedTotalVnd: estimatedKeepTotal,
      keepMentionsBudgetGapVnd: budgetGap > 0 ? budgetGap : 0,
      hasHardConflict,
    };
  }
}
