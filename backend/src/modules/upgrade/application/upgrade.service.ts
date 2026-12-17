import { aggregate } from '../../../shared/utils/core-quantity.js';
import { sumAddonsWatts } from '../../../shared/utils/addon-power.js';
import type { CatalogQueryPort, ComponentRecord, WorkloadRecord } from '../../catalog/contracts/index.js';
import { EXPANSION_CATEGORIES, PERIPHERAL_CATEGORIES } from '../../catalog/contracts/index.js';
import type { BuildSlotsInput, CompatibilityCheckOutput, RuleId } from '../../compatibility/contracts/index.js';
import type { ScoreBreakdown, ScoringInput } from '../../scoring/contracts/index.js';
import { ValidationAppError } from '../../../shared/errors/app-error.js';
import { upgradeSlots, type UpgradePart, type UpgradePlan, type UpgradeRequest, type UpgradeResult, type UpgradeSlot } from '../contracts/index.js';

const primarySlots = ['CPU', 'GPU', 'RAM', 'SSD'] as const;
const companionSlots = ['PSU', 'MAINBOARD'] as const;
const maxPerSlot = 24;
const labels: Record<UpgradeSlot, string> = {
  CPU: 'Bộ xử lý', GPU: 'Card đồ họa', RAM: 'RAM', SSD: 'Ổ lưu trữ',
  PSU: 'Bộ nguồn', MAINBOARD: 'Bo mạch chủ', CASE: 'Vỏ máy', COOLER: 'Tản nhiệt',
};
const ruleSpecs: Record<RuleId, string> = {
  R1: 'chân cắm bộ xử lý và bo mạch chủ',
  R2: 'chuẩn RAM và số khe cắm trên bo mạch chủ',
  R3: 'kích thước bo mạch chủ và vỏ máy',
  R4: 'công suất bộ xử lý, card đồ họa và nguồn hoặc trạng thái đồ họa tích hợp',
  R5: 'đầu cấp điện của nguồn, bộ xử lý và card đồ họa',
  R6: 'chiều dài card đồ họa và khoảng trống trong vỏ',
  R7: 'chân cắm và kích thước tản nhiệt',
  R8: 'khay ổ cứng trong vỏ máy',
  R9: 'vị trí lắp quạt của vỏ máy',
  R10: 'khe cắm mở rộng trên bo mạch chủ',
};
const coreRules: RuleId[] = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'];
type Parts = Partial<Record<UpgradeSlot, ComponentRecord>>;
type Swap = { slot: UpgradeSlot; to: ComponentRecord; addition?: boolean; needsCompanion: boolean };

function summary(part: ComponentRecord, quantity = 1): UpgradePart {
  return { id: part.id, name: part.name, category: part.category, quantity };
}

function compareSpecs(a: ScoringInput, b: ScoringInput) {
  const watts = (x: ScoringInput) => 70 + x.cpu.tdpWatts! + (x.gpu?.tdpWatts ?? 0) + sumAddonsWatts(x.addons);
  const fields: [string, (x: ScoringInput) => string][] = [
    ['CPU · điểm chuẩn', x => String(x.cpu.benchmarkScore)],
    ['Đồ họa · điểm chuẩn', x => String(x.gpu?.benchmarkScore ?? x.cpu.igpuBenchmarkScore)],
    ['Bộ nhớ đồ họa', x => !x.gpu ? 'Dùng chung' : x.gpu.vramGb ? x.gpu.vramGb + ' GB' : 'Chưa rõ'],
    ['RAM', x => x.ram.ramCapacityGb + ' GB'],
    ['SSD', x => x.ssd.ssdCapacityGb + ' GB'],
    ['Tải ước tính', x => watts(x) + ' W'],
    ['Nguồn', x => x.psu.psuWattage + ' W'],
  ];
  return fields.map(([label, read]) => ({ label, before: read(a), after: read(b) }));
}

function highlights(plans: UpgradePlan[]) {
  if (!plans.length) return [];
  // Sorted by descending gain, then ascending cost. Drop strictly inferior choices.
  let cheapestSeen = Infinity;
  let previousGain = Infinity;
  plans = plans.filter(p => {
    if (p.costVnd > cheapestSeen || (p.costVnd === cheapestSeen && p.gain < previousGain)) return false;
    cheapestSeen = p.costVnd;
    previousGain = p.gain;
    return true;
  });
  const useful = plans.filter(p => p.gain >= 1);
  const pool = useful.length ? useful : plans;
  const cheapest = pool.reduce((a,b) => a.costVnd <= b.costVnd ? a : b);
  const value = pool.reduce((a,b) => a.gain * b.costVnd >= b.gain * a.costVnd ? a : b);
  plans[0]!.badges.push('Hiệu năng cao nhất');
  cheapest.badges.push('Tiết kiệm nhất');
  value.badges.push(value.verdict === 'Chưa đáng nâng cấp' ? 'Điểm tăng/chi phí cao nhất' : 'Đáng tiền nhất');
  const selected = new Set([plans[0]!, cheapest, value]);
  for (const plan of plans) {
    if (selected.size >= 3) break;
    selected.add(plan);
  }
  return plans.filter(p => selected.has(p));
}

export class UpgradeService {
  constructor(
    private readonly catalog: Pick<CatalogQueryPort, 'findComponents' | 'findComponentsByIds' | 'findWorkloadById'>,
    private readonly compatibility: (build: BuildSlotsInput) => CompatibilityCheckOutput,
    private readonly scoring: (build: ScoringInput) => Pick<ScoreBreakdown, 'sFit' | 'sPerf'>,
  ) {}

  // Implements: BR-011
  async search(input: UpgradeRequest): Promise<UpgradeResult> {
    const ids = [...Object.values(input.components), ...input.addons.map((a) => a.componentId), ...input.peripheralIds]
      .filter((id): id is string => Boolean(id));
    const byId = new Map((await this.catalog.findComponentsByIds(ids)).map((item) => [item.id, item]));
    const resolve = (id: string, categories: readonly string[]) => {
      const item = byId.get(id);
      if (!item || !categories.includes(item.category)) {
        throw new ValidationAppError('INVALID_UPGRADE_PART', 'Một linh kiện không tồn tại hoặc nằm sai nhóm.');
      }
      return item;
    };
    const owned: Parts = {};
    for (const slot of upgradeSlots) {
      const id = input.components[slot];
      if (id) owned[slot] = resolve(id, [slot]);
    }
    const addons = input.addons.map((a) => ({ component: resolve(a.componentId, EXPANSION_CATEGORIES), quantity: a.quantity }));
    const peripherals = input.peripheralIds.map((id) => resolve(id, PERIPHERAL_CATEGORIES));
    const quantity = (slot: UpgradeSlot) => slot === 'RAM' || slot === 'SSD' ? input.quantities?.[slot] ?? 1 : 1;
    for (const slot of ['RAM','SSD'] as const) {
      if (owned[slot]) owned[slot] = aggregate(owned[slot], input.quantities);
    }
    const missing = upgradeSlots.filter((slot) => !owned[slot] && !(slot === 'GPU' && input.useIgpu));
    if (missing.length) {
      return { status: 'incomplete', baselineScore: null, plans: [], limited: false,
        analysis: ['Phân tích sơ bộ · Chưa xác nhận tương thích hoặc đề xuất mua.',
          owned.RAM?.ramCapacityGb ? 'RAM hiện có ' + owned.RAM.ramCapacityGb + ' GB' : 'Cần biết dung lượng và chuẩn RAM.',
          owned.SSD?.ssdCapacityGb ? 'SSD hiện có ' + owned.SSD.ssdCapacityGb + ' GB' : 'Kiểm tra dung lượng ổ lưu trữ.',
          !owned.PSU ? 'Thiếu nguồn nên chưa thể xác minh tải điện.' : 'Cần đủ CPU và đồ họa để xác minh tải điện.'],
        reasons: missing.map((slot) => `Chưa chọn ${labels[slot].toLowerCase()} đang dùng.`) };
    }

    const workload = await this.catalog.findWorkloadById(({ gaming: 'gaming_1080p', office: 'office_igpu', storage: 'office_igpu', ai: 'video_editing_4k',
      design: 'video_editing_4k', vm: 'web_dev_docker', multitask: 'web_dev_docker',
      gaming_2k_aaa: 'gaming_2k_aaa', video_editing_4k: 'video_editing_4k', web_dev_docker: 'web_dev_docker' })[input.workload]);
    if (!workload) throw new ValidationAppError('UPGRADE_WORKLOAD_MISSING', 'Danh mục chưa có dữ liệu cho nhu cầu này.');

    const build = (parts: Parts): ScoringInput => ({
      cpu: parts.CPU!, mainboard: parts.MAINBOARD!, ram: parts.RAM!, gpu: parts.GPU,
      psu: parts.PSU!, casePart: parts.CASE!, cooler: parts.COOLER!, ssd: parts.SSD!,
      useIgpu: input.useIgpu && !parts.GPU, addons, peripherals, workload,
    });
    const baseline = build(owned);
    const current = this.compatibility(baseline);
    if (!current.isCompatible) {
      return { status: 'blocked', baselineScore: null, plans: [], limited: false,
        reasons: ['Hãy kiểm tra lại cấu hình máy đang dùng.', ...current.issues.map(issue => issue.message)] };
    }
    const rules = [...coreRules];
    if (addons.some(({ component }) => component.category === 'HDD')) rules.push('R8');
    if (addons.some(({ component }) => component.category === 'CASE_FAN')) rules.push('R9');
    if (addons.some(({ component }) => component.category === 'EXPANSION_CARD')) rules.push('R10');
    const missingSpecs = (result: CompatibilityCheckOutput) => {
      if (result.verificationStatus !== 'PARTIAL') return [];
      const gaps = rules.filter(id => !result.checkedRules.includes(id));
      return gaps.length ? gaps.map(rule => `Thiếu thông số để xác minh ${ruleSpecs[rule]}.`) :
        ['Một phần thông số lắp ráp chưa được xác minh.'];
    };
    const baselineMissing = [...missingSpecs(current), ...this.missingScore(baseline)];
    if (baselineMissing.length) {
      return { status: 'incomplete', baselineScore: null, plans: [], limited: false, reasons: baselineMissing };
    }
    const grade = (pc: ScoringInput) => {
      const score = this.score(pc, workload);
      const capacity = (gb: number, target: number) => Math.min(100, gb * 100 / target);
      const ram = pc.ram.ramCapacityGb!;
      const vram = pc.gpu?.vramGb ?? 0;
      const adjusted = input.workload === 'storage' ? capacity(pc.ssd.ssdCapacityGb!, 2000)
        : input.workload === 'ai' ? score * .4 + capacity(vram, 16) * .6
        : input.workload === 'design' ? score * .7 + capacity(vram, 8) * .3
        : input.workload === 'vm' || input.workload === 'multitask' ?
          score * .5 + capacity(ram, input.workload === 'vm' ? 64 : 32) * .5 : score;
      return Math.round(adjusted * 100) / 100;
    };
    const baselineScore = grade(baseline);
    const catalog = await this.catalog.findComponents();
    const reasons = new Set<string>();
    const suggestions = new Map<string, NonNullable<UpgradeResult['suggestions']>[number]>();
    const potential = new Map<UpgradeSlot, number>();
    let minimum = Infinity;
    let fewestBlockers = Infinity;
    const incompatibilities = new Set<string>();
    const incomplete = new Set<string>();
    let limited = false;
    let evaluated = 0;
    const plans: UpgradePlan[] = [];
    const singleGains = new Map<Swap, number>();
    const slots = [...primarySlots, ...companionSlots].filter((slot) => owned[slot] || (slot === 'GPU' && input.addSlots?.includes('GPU')));
    const options = slots.map((slot) => {
      const options = catalog.filter((part) => part.category === slot && part.id !== owned[slot]?.id && part.isActive)
        .sort((a, b) => Number(a.stockQuantity < 1 || a.priceVnd > input.budgetVnd) -
          Number(b.stockQuantity < 1 || b.priceVnd > input.budgetVnd) ||
          a.priceVnd - b.priceVnd || a.id.localeCompare(b.id));
      if (options.length > maxPerSlot) limited = true;
      return Array.from(new Map(options.map((part) => [part.id, part])).values()).slice(0, maxPerSlot)
        .map((to): Swap => ({ slot, to, addition: !owned[slot], needsCompanion: false }));
    });

    const review = (swaps: Swap[], result: CompatibilityCheckOutput, next: ScoringInput) => {
      if (!result.isCompatible) {
        for (const issue of result.issues) incompatibilities.add(issue.message);
        return;
      }
      if (result.verificationStatus === 'PARTIAL') {
        for (const message of missingSpecs(result)) incomplete.add(message);
        return;
      }
      if (input.workload === 'storage' && !swaps.some(s => s.slot === 'SSD')) {
        evaluated += 1;
        return;
      }
      if (swaps.some(s => s.slot === 'SSD' && !s.addition && (s.to.ssdCapacityGb ?? 0) < owned.SSD!.ssdCapacityGb!)) return;
      if (swaps.some(({ slot, to }) => slot === 'SSD' && (!owned.SSD?.ssdInterface || owned.SSD.ssdInterface !== to.ssdInterface))) {
        incomplete.add('Chưa thể xác nhận loại kết nối của ổ lưu trữ thay thế trên bo mạch hiện tại.');
        return;
      }
      const missingScore = this.missingScore(next);
      if (missingScore.length) {
        for (const message of missingScore) incomplete.add(message);
        return;
      }
      evaluated += 1;
      const scoreAfter = grade(next);
      const gain = Math.round((scoreAfter - baselineScore) * 100) / 100;
      if (gain <= 0) return;
      // A second purchase must improve on each feasible single swap.
      if (swaps.length >= 2 && swaps.some(swap => (singleGains.get(swap) ?? 0) >= gain)) return;
      const costVnd = swaps.reduce((sum, { to }) => sum + to.priceVnd, 0);
      const blockers = new Set<string>();
      for (const { slot, to } of swaps) {
        if (input.lockedSlots.includes(slot)) blockers.add(`${labels[slot]} đang được đánh dấu bắt buộc giữ.`);
        else if ((slot === 'PSU' || slot === 'MAINBOARD') && !input.allowedCompanions.includes(slot)) {
          blockers.add(`${labels[slot]} cần thay kèm nhưng chưa được cho phép.`);
        }
        if (to.stockQuantity < 1) blockers.add(`${to.name} đang hết hàng.`);
      }
      if (costVnd > input.budgetVnd) blockers.add('Có phương án cải thiện nhưng tổng tiền vượt ngân sách đã nhập.');
      const available = swaps.every(s => s.to.stockQuantity > 0);
      if (available && swaps.length === 1) {
        const slot = swaps[0]!.slot;
        potential.set(slot, Math.max(gain, potential.get(slot) ?? 0));
      }
      if (available && blockers.size === 1) {
        if (costVnd > input.budgetVnd) minimum = Math.min(minimum, costVnd);
        else for (const { slot } of swaps) {
          const locked = input.lockedSlots.includes(slot);
          const allow = (slot === 'PSU' || slot === 'MAINBOARD') && !input.allowedCompanions.includes(slot) ? slot : undefined;
          if (locked || allow) suggestions.set(slot, {
            label: [locked && 'Bỏ khóa', allow && (locked ? 'cho phép thay kèm' : 'Cho phép thay kèm')].filter(Boolean).join(' và ') +
              ' ' + (slot === 'RAM' ? 'RAM' : labels[slot].toLowerCase()),
            unlock: locked ? slot : undefined, allow,
          });
        }
      }
      if (blockers.size) {
        // Explain the closest feasible alternatives, not every rejected combination.
        if (blockers.size > fewestBlockers) return;
        if (blockers.size < fewestBlockers) reasons.clear();
        fewestBlockers = blockers.size;
        for (const message of blockers) reasons.add(message);
        return;
      }
      if (swaps.length === 1) singleGains.set(swaps[0]!, gain);
      const changedSlots = new Set(swaps.filter(s => !s.addition).map(({ slot }) => slot));
      const rate = gain * 1_000_000 / Math.max(1, costVnd);
      plans.push({
        comparison: compareSpecs(baseline, next), badges: [],
        verdict: gain < 1 || rate < 0.25 ? 'Chưa đáng nâng cấp' :
          gain < 3 || rate < 1 ? 'Cần cân nhắc' : 'Đáng nâng cấp',
        id: swaps.map(({ slot, to }) => `${slot}:${to.id}`).sort().join('|'),
        kept: [
          ...upgradeSlots.flatMap((slot) => owned[slot] && !changedSlots.has(slot) ? [summary(owned[slot]!, quantity(slot))] : []),
          ...addons.map(({ component, quantity }) => summary(component, quantity)), ...peripherals.map((part) => summary(part)),
        ],
        changes: swaps.map(({ slot, to, addition }) => ({ slot, addition, from: addition ? null : summary(owned[slot]!, quantity(slot)), to: summary(to), priceVnd: to.priceVnd })),
        costVnd, scoreBefore: baselineScore, scoreAfter, gain,
        warnings: [...result.warnings.map(({ message }) => message),
          ...swaps.flatMap(s => s.addition && s.slot === 'SSD' ? ['Khe SSD trống do bạn xác nhận.'] :
            s.addition && s.slot === 'RAM' ? ['Kiểm tra giới hạn dung lượng và khả năng chạy chung hai bộ RAM trước khi mua.'] : [])],
        rankingReason: costVnd ? `Tăng khoảng ${rate.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} điểm mỗi triệu đồng.` : 'Không tốn thêm chi phí.',
      });
    };

    for (const group of options) {
      for (const swap of group) {
        if (swap.slot === 'PSU' || swap.slot === 'MAINBOARD') continue;
        const next = build({ ...owned, [swap.slot]: swap.to });
        const result = this.compatibility(next);
        swap.needsCompanion = !result.isCompatible;
        review([swap], result, next);
      }
    }
    for (const slot of ['RAM','SSD'] as const) {
      if (!input.addSlots?.includes(slot) || quantity(slot) !== 1) continue;
      const to = catalog.find(c => c.id === owned[slot]?.id && c.isActive);
      if (!to) continue;
      if (slot === 'RAM' && (!to.ramSticks || !baseline.mainboard.ramSlots || to.ramSticks * 2 > baseline.mainboard.ramSlots)) {
        incompatibilities.add('Không đủ khe hoặc thiếu số khe cho bộ RAM thứ hai.');
        continue;
      }
      const next = build({ ...owned, [slot]: aggregate(to, { [slot]: 2 }) });
      review([{ slot, to, addition: true, needsCompanion: false }], this.compatibility(next), next);
    }
    for (const [index, group] of options.entries()) {
      for (const other of options.slice(index + 1)) {
        for (const first of group) {
          for (const second of other) {
            const secondIsCompanion = second.slot === 'PSU' || second.slot === 'MAINBOARD';
            if ((first.slot === 'PSU' || first.slot === 'MAINBOARD') || (secondIsCompanion && !first.needsCompanion)) continue;
            const next = build({ ...owned, [first.slot]: first.to, [second.slot]: second.to });
            review([first, second], this.compatibility(next), next);
          }
        }
      }
    }
    // Only transition platforms when both the socket and memory generation require it.
    const groupFor = (slot: typeof slots[number]) => options[slots.indexOf(slot)] ?? [];
    for (const cpu of groupFor('CPU')) {
      if (!cpu.needsCompanion || cpu.to.socket === baseline.mainboard.socket) continue;
      for (const board of groupFor('MAINBOARD')) {
        if (board.to.socket !== cpu.to.socket || board.to.ramType === baseline.ram.ramType) continue;
        for (const ram of groupFor('RAM')) {
          if (ram.to.ramType !== board.to.ramType) continue;
          const next = build({ ...owned, CPU: cpu.to, MAINBOARD: board.to, RAM: ram.to });
          review([cpu, board, ram], this.compatibility(next), next);
        }
      }
    }
    plans.sort((a, b) => b.gain - a.gain || a.costVnd - b.costVnd || a.changes.length - b.changes.length || a.id.localeCompare(b.id));
    let status: UpgradeResult['status'] = 'blocked';
    if (plans.length) status = 'found';
    else if (incomplete.size && !reasons.size) status = 'incomplete';
    else if (!limited && evaluated && reasons.size === 0) status = 'keep';
    const messages = status === 'found' ? [] : status === 'keep'
      ? ['Giữ máy hiện tại. Không tìm thấy phương án cải thiện trong phạm vi đã xét.']
      : reasons.size ? [...reasons] : [...incomplete, ...incompatibilities];
    if (input.workload === 'storage' && !plans.length && quantity('SSD') === 1 &&
        !input.addSlots?.includes('SSD') && !input.lockedSlots.includes('SSD') && baseline.ssd.ssdCapacityGb! < 2000) {
      messages.unshift('Nếu còn khe tương thích, hãy xác nhận cho phép thêm SSD cùng mã rồi tìm lại.');
    }
    if (status === 'blocked' && !messages.length) messages.push('Chưa có linh kiện thay thế phù hợp trong danh mục đã xét.');
    if (minimum <= 1_000_000_000) suggestions.set('budget', {
      budget: minimum, label: `Tăng thêm ${(minimum - input.budgetVnd).toLocaleString('vi-VN')} ₫ lên ${minimum.toLocaleString('vi-VN')} ₫`,
    });
    const best = [...potential].sort((a,b) => b[1] - a[1])[0];
    const targetRam = input.workload === 'vm' ? 64 : workload.minRamGb;
    const targetSsd = input.workload === 'storage' ? 2000 : workload.minSsdGb;
    const targetVram = input.workload === 'ai' ? 16 : workload.minVramGb;
    const analysis = [
      best ? `Nếu chỉ thay một món, ${labels[best[0]].toLowerCase()} có thể tăng nhiều nhất (+${best[1].toLocaleString('vi-VN')} điểm). Chưa tính khóa và ngân sách.` :
        'Chưa thấy món đơn lẻ còn hàng giúp tăng điểm trong phạm vi đã xét.',
      'Điểm ước tính dùng để so sánh, không dự báo FPS thực tế.',
      input.workload === 'storage' ? 'Ưu tiên dung lượng SSD đến 2.000 GB.' :
        input.workload === 'ai' || input.workload === 'design' ? `Ưu tiên bộ nhớ đồ họa ${input.workload === 'ai' ? 16 : 8} GB. Cần kiểm tra hỗ trợ phần mềm riêng.` :
        input.workload === 'vm' || input.workload === 'multitask' ? `Ưu tiên RAM đến ${input.workload === 'vm' ? 64 : 32} GB.` :
        `Điểm hiệu năng ưu tiên ${workload.alphaCpu > .5 ? 'CPU' : workload.alphaCpu === .5 ? 'cân bằng CPU và đồ họa' : 'đồ họa'} cho ${workload.name}.`,
      ...(['CPU', 'GPU'] as const).filter(slot => owned[slot]).map(slot =>
        labels[slot] + (potential.has(slot) ? `: có thể tăng tới ${potential.get(slot)!.toLocaleString('vi-VN')} điểm.` : ': chưa thấy lợi ích khi thay riêng.')),
      `RAM ${baseline.ram.ramCapacityGb} GB · ${baseline.ram.ramCapacityGb! < targetRam ? 'dưới' : 'đạt'} mục tiêu ${targetRam} GB. Đã dùng ${baseline.ram.ramSticks}/${baseline.mainboard.ramSlots} khe.`,
      `SSD ${baseline.ssd.ssdCapacityGb} GB · ${baseline.ssd.ssdCapacityGb! < targetSsd ? 'dưới' : 'đạt'} mục tiêu ${targetSsd} GB.`,
      ...(targetVram && input.workload !== 'storage' ? [baseline.gpu?.vramGb ?
        `Bộ nhớ đồ họa ${baseline.gpu.vramGb} GB · ${baseline.gpu.vramGb < targetVram ? 'dưới' : 'đạt'} mục tiêu ${targetVram} GB.` :
        'Chưa xác minh được bộ nhớ đồ họa riêng.'] : []),
      `Nguồn ${baseline.psu.psuWattage} W đáp ứng tải ước tính của máy hiện tại.`,
    ];
    return { status, baselineScore, analysis, suggestions: plans.length ? [] : [...suggestions.values()], plans: highlights(plans), reasons: messages.slice(0, 12), limited };
  }

  private missingScore(build: ScoringInput): string[] {
    const fields = [
      [build.cpu.benchmarkScore, build.cpu.name, 'điểm bộ xử lý'],
      [build.useIgpu ? build.cpu.igpuBenchmarkScore : build.gpu?.benchmarkScore,
        build.useIgpu ? build.cpu.name : build.gpu?.name, 'điểm đồ họa'],
      [build.ram.ramCapacityGb, build.ram.name, 'dung lượng RAM'],
      [build.ssd.ssdCapacityGb, build.ssd.name, 'dung lượng ổ lưu trữ'],
    ] as const;
    return fields.flatMap(([value, part, field]) => value == null ? [`Thiếu ${field} của ${part}.`] : []);
  }

  private score(build: ScoringInput, workload: WorkloadRecord) {
    const { sPerf, sFit } = this.scoring(build);
    return Math.round(100 * (sPerf * workload.betaPerf + sFit * workload.betaFit) /
      (workload.betaPerf + workload.betaFit)) / 100;
  }
}
