import { describe, expect, it } from 'vitest';
import { checkUpgradePower, UpgradeService } from '../src/modules/upgrade/application/upgrade.service.js';
import { upgradeRequestSchema, type UpgradeRequest } from '../src/modules/upgrade/contracts/index.js';
import type { ComponentRecord, WorkloadRecord } from '../src/modules/catalog/contracts/index.js';
import type { BuildSlotsInput } from '../src/modules/compatibility/contracts/index.js';
import { CompatibilityEngine } from '../src/modules/compatibility/index.js';

const part = (category: ComponentRecord['category'], id: string, data: Partial<ComponentRecord> = {}) =>
  ({ category, id, name: id, priceVnd: 1, stockQuantity: 0, isActive: true, benchmarkScore: 50,
    ramCapacityGb: 16, ssdCapacityGb: 512, ssdInterface: 'NVMe_PCIe4', ...data }) as ComponentRecord;
const owned = [
  part('CPU', 'cpu'), part('MAINBOARD', 'board'), part('RAM', 'ram'), part('GPU', 'card'),
  part('PSU', 'power'), part('CASE', 'case'), part('COOLER', 'cooler'), part('SSD', 'ssd'),
  part('HDD', 'disk'),
];
const faster = part('GPU', 'faster', { priceVnd: 4_000_000, stockQuantity: 1, benchmarkScore: 70 });
const power = part('PSU', 'strong', { priceVnd: 1_000_000, stockQuantity: 1 });
const request: UpgradeRequest = {
  components: { CPU: 'cpu', MAINBOARD: 'board', RAM: 'ram', GPU: 'card', PSU: 'power',
    CASE: 'case', COOLER: 'cooler', SSD: 'ssd' },
  useIgpu: false, addons: [{ componentId: 'disk', quantity: 2 }], peripheralIds: [],
  workload: 'gaming', budgetVnd: 5_000_000, lockedSlots: [], allowedCompanions: ['PSU'],
};
function service(catalog = [faster, power], machine = owned) {
  return new UpgradeService({
    findComponents: async () => catalog, findComponentsByIds: async () => machine,
    findWorkloadById: async () => ({ betaPerf: 1, betaFit: 0 }) as WorkloadRecord,
  }, (build: BuildSlotsInput) => {
    const isCompatible = build.gpu?.id !== 'faster' || build.psu?.id === 'strong';
    return { isCompatible, verificationStatus: 'VERIFIED', checkedRules: [],
      warnings: [], issues: isCompatible ? [] : [{ ruleId: 'R4', severity: 'ERROR', message: 'Nguồn không đủ' }] };
  }, (build) => ({ sPerf: build.gpu?.benchmarkScore ?? build.cpu.igpuBenchmarkScore ?? 0, sFit: 50 }));
}

describe('PC upgrade recommendations', () => {
  it('changes platforms only with permission, the full budget and all three slots unlocked', async () => {
    const old = owned.map(p => ({ ...p, socket: 'AM4', ramType: 'DDR4' }));
    const candidates = (['CPU','MAINBOARD','RAM'] as const).map(slot =>
      part(slot, 'new-' + slot, { socket: 'AM5', ramType: 'DDR5', stockQuantity: 1, priceVnd: 1000, benchmarkScore: 85 }));
    const solver = new UpgradeService({
      findComponents: async () => candidates, findComponentsByIds: async () => old,
      findWorkloadById: async () => ({ betaPerf: 1, betaFit: 0 }) as WorkloadRecord,
    }, pc => ({
      isCompatible: pc.cpu?.socket === pc.mainboard?.socket && pc.ram?.ramType === pc.mainboard?.ramType,
      verificationStatus: 'VERIFIED', checkedRules: [], warnings: [], issues: [],
    }), pc => ({ sPerf: pc.cpu.benchmarkScore!, sFit: 50 }));
    const allowed: UpgradeRequest = { ...request, allowedCompanions: ['MAINBOARD'], budgetVnd: 3000 };
    const result = await solver.search(allowed);
    expect(result.plans[0]?.changes.map(c => c.slot)).toEqual(['CPU','MAINBOARD','RAM']);
    expect(result.plans[0]?.costVnd).toBe(3000);
    for (const slot of ['CPU','MAINBOARD','RAM'] as const) {
      expect((await solver.search({ ...allowed, lockedSlots: [slot] })).plans).toHaveLength(0);
    }
    expect((await solver.search(request)).plans).toHaveLength(0);
    expect((await solver.search({ ...allowed, budgetVnd: 2999 })).plans).toHaveLength(0);
  });

  it('replaces a single RAM kit with a larger kit and charges only the new kit', async () => {
    const ram = part('RAM','ram-32',{ ramSticks: 2, ramCapacityGb: 32, stockQuantity: 1, priceVnd: 900000 });
    const result = await service([ram]).search({ ...request, workload: 'vm' });
    expect(result.plans[0]?.costVnd).toBe(900000);
    expect(result.plans[0]?.changes[0]).toMatchObject({ addition: false, from: { id: 'ram', quantity: 1 }, to: { quantity: 1 } });
    expect(result.plans[0]?.comparison).toContainEqual({ label: 'RAM', before: '16 GB', after: '32 GB' });
  });

  it('replaces a single SSD, rejects old quantity fields, and honors locks', async () => {
    const disk = part('SSD','ssd-bigger',{ ssdCapacityGb: 1000, stockQuantity: 1, priceVnd: 800000 });
    const storage: UpgradeRequest = { ...request, workload: 'storage' };
    const solver = service([disk]);
    const result = await solver.search(storage);
    expect(result.plans[0]?.changes[0]).toMatchObject({ addition: false, from: { id: 'ssd', quantity: 1 }, priceVnd: 800000 });
    expect(result.plans[0]?.kept.some(p => p.id === 'ssd')).toBe(false);
    expect((await solver.search({ ...storage, lockedSlots: ['SSD'] })).plans).toHaveLength(0);
    expect(upgradeRequestSchema.safeParse({ ...storage, components: {}, addons: [], quantities: { SSD: 2 } }).success).toBe(false);
    expect(upgradeRequestSchema.safeParse({ ...storage, components: {}, addons: [], addSlots: ['SSD'] }).success).toBe(false);
  });

  it('requires explicit consent to add a discrete GPU', async () => {
    const machine = owned.map(p => p.id === 'cpu' ? { ...p, igpuBenchmarkScore: 20 } : p);
    const solver = service([{ ...faster, id: 'new' }],machine);
    const pc = { ...request, components: { ...request.components, GPU: undefined }, useIgpu: true };
    expect((await solver.search(pc)).plans).toHaveLength(0);
    expect((await solver.search({ ...pc, allowDiscreteGpu: true })).plans[0]?.changes[0]?.addition).toBe(true);
  });

  it('selects distinct representatives, merges ties and flags marginal gains', async () => {
    const cards = [[90,5000000],[85,4900000],[80,4700000],[75,2000000],[52,1000000],[50.1,100]].map(([benchmarkScore, priceVnd], i) =>
      part('GPU', 'test'+i, { benchmarkScore, priceVnd, stockQuantity: 1 }));
    const result = await service(cards).search(request);
    expect(result.analysis?.[0]).toContain('card đồ họa');
    expect(result.plans.map(p => p.id)).toEqual(['GPU:test0','GPU:test3','GPU:test4']);
    expect(result.plans.map(p => p.badges[0])).toEqual(['Hiệu năng cao nhất','Đáng tiền nhất','Tiết kiệm nhất']);
    const marginal = await service(cards.slice(-1)).search(request);
    expect(marginal.plans[0]?.verdict).toBe('Chưa đáng nâng cấp');
    expect(marginal.plans[0]?.badges).toHaveLength(3);
  });

  it('only suggests adjustments that clear all remaining blockers', async () => {
    const low = { ...request, budgetVnd: 4999999 };
    expect((await service().search(low)).suggestions?.[0]?.budget).toBe(5000000);
    expect((await service().search({ ...low, lockedSlots: ['GPU'] })).suggestions).toEqual([]);
    expect((await service().search({ ...request, lockedSlots: ['GPU'] })).suggestions?.[0]?.unlock).toBe('GPU');
    expect((await service().search({ ...request, allowedCompanions: [] })).suggestions?.[0]?.allow).toBe('PSU');
    expect((await service([{ ...faster, stockQuantity: 0 },power]).search(low)).suggestions).toEqual([]);
  });

  it('requires a verifiable baseline and names missing expansion specifications', async () => {
    const solver = new UpgradeService({
      findComponents: async () => [], findComponentsByIds: async () => owned,
      findWorkloadById: async () => ({ betaPerf: 1, betaFit: 0 }) as WorkloadRecord,
    }, () => ({
      isCompatible: true, verificationStatus: 'PARTIAL', warnings: [], issues: [],
      checkedRules: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'],
    }), () => { throw new Error('Should not score an unverified machine'); });
    const result = await solver.search(request);
    expect(result).toMatchObject({ status: 'incomplete', baselineScore: null, plans: [] });
    expect(result.reasons.join(' ')).toContain('khay ổ cứng');
  });

  it('keeps useful two-part changes and retains only the cheaper single on equal gains', async () => {
    const cpu = part('CPU', 'next', { benchmarkScore: 70, priceVnd: 2_000_000, stockQuantity: 1 });
    const gpu = { ...faster, id: 'better', priceVnd: 3_000_000 };
    const solver = new UpgradeService({
      findComponents: async () => [cpu, gpu], findComponentsByIds: async () => owned,
      findWorkloadById: async () => ({ betaPerf: 1, betaFit: 0 }) as WorkloadRecord,
    }, () => ({ isCompatible: true, verificationStatus: 'VERIFIED', checkedRules: [], warnings: [], issues: [] }),
    (build) => ({ sPerf: (build.cpu.benchmarkScore! + build.gpu!.benchmarkScore!) / 2, sFit: 50 }));
    const result = await solver.search(request);
    expect(result.plans.map(p => [p.gain, p.costVnd])).toEqual([[20, 5000000], [10, 2000000]]);
    const locked = await solver.search({ ...request, lockedSlots: ['CPU', 'GPU'], budgetVnd: 2_000_000 });
    expect(locked.reasons).toEqual(['Bộ xử lý đang được đánh dấu bắt buộc giữ.']);
  });

  it('counts both retained disks in the power check for discrete and integrated graphics', () => {
    const engine = new CompatibilityEngine();
    for (const useIgpu of [true, false]) {
      const base = 65 + 70 + (useIgpu ? 0 : 170);
      const build = (watts: number) => ({
        cpu: part('CPU', 'cpu', { hasIntegratedGpu: true, tdpWatts: 65 }),
        gpu: useIgpu ? undefined : part('GPU', 'card', { tdpWatts: 170 }),
        useIgpu, psu: part('PSU', 'power', { psuWattage: watts }),
        addons: [{ component: part('HDD', 'disk'), quantity: 2 }],
      });
      const check = (watts: number) => {
        const input = build(watts);
        return checkUpgradePower(input, engine.evaluate(input)).issues.some(issue => issue.ruleId === 'R4');
      };
      expect(engine.evaluate(build(base + 15)).issues.some(issue => issue.ruleId === 'R4')).toBe(true);
      expect(engine.evaluate(build(base + 16)).issues.some(issue => issue.ruleId === 'R4')).toBe(false);
      expect(check(base + 15)).toBe(true);
      expect(check(base + 16)).toBe(false);
    }
  });

  it('does not score an impossible current machine as a working PC', async () => {
    const invalid = { ...request, components: { ...request.components, GPU: 'faster' } };
    const result = await service([], [...owned, faster]).search(invalid);
    expect(result).toMatchObject({ status: 'blocked', baselineScore: null, plans: [] });
    expect(result.reasons.join(' ')).toContain('Nguồn không đủ');
  });

  it('does not sell an extra SSD when a GPU alone achieves the same score', async () => {
    const gpu = { ...faster, id: 'standalone' };
    const disk = part('SSD', 'extra', { stockQuantity: 1, priceVnd: 500_000 });
    const result = await service([gpu, disk]).search(request);
    expect(result.plans.map((plan) => plan.id)).toEqual(['GPU:standalone']);
  });

  it('only replaces a motherboard when required and permitted', async () => {
    const cpu = part('CPU', 'next', { benchmarkScore: 85, stockQuantity: 1 });
    const board = part('MAINBOARD', 'new-board', { stockQuantity: 1 });
    const solver = new UpgradeService({
      findComponents: async () => [cpu, board], findComponentsByIds: async () => owned,
      findWorkloadById: async () => ({ betaPerf: 1, betaFit: 0 }) as WorkloadRecord,
    }, (build) => ({
      isCompatible: build.cpu?.id !== 'next' || build.mainboard?.id === 'new-board',
      verificationStatus: 'VERIFIED', checkedRules: [], warnings: [], issues: [],
    }), (build) => ({ sPerf: build.cpu.benchmarkScore!, sFit: 50 }));
    const allowed: UpgradeRequest = { ...request, allowedCompanions: ['MAINBOARD'] };
    expect((await solver.search(request)).plans).toHaveLength(0);
    expect((await solver.search(allowed)).plans[0]?.changes.map(x => x.slot)).toEqual(['CPU', 'MAINBOARD']);
    expect((await solver.search({ ...allowed, lockedSlots: ['MAINBOARD'] })).plans).toHaveLength(0);
  });
  it('combines a card and required power supply, charging exactly the budget', async () => {
    const result = await service().search(request);
    expect(result.status).toBe('found');
    expect(result.plans[0]).toMatchObject({ costVnd: 5_000_000, scoreBefore: 50, scoreAfter: 70, gain: 20 });
    expect(result.plans[0]?.changes.map((x) => x.slot)).toEqual(['GPU', 'PSU']);
    expect(result.plans[0]?.kept).toContainEqual({ id: 'disk', name: 'disk', category: 'HDD', quantity: 2 });
  });

  it('explains the actual budget, consent, lock, and stock constraints', async () => {
    for (const [input, reason] of [
      [{ ...request, budgetVnd: 4_999_999 }, /ngân sách/],
      [{ ...request, allowedCompanions: [] }, /chưa được cho phép/],
      [{ ...request, lockedSlots: ['PSU'] }, /bắt buộc giữ/],
    ] as const) {
      const result = await service().search(input as UpgradeRequest);
      expect(result.plans).toHaveLength(0);
      expect(result.reasons.join(' ')).toMatch(reason);
    }
    expect((await service([{ ...faster, stockQuantity: 0 }, power]).search(request)).reasons.join(' ')).toMatch(/hết hàng/);
  });

  it('keeps the PC when verified alternatives have no score improvement', async () => {
    const result = await service([part('GPU', 'same-score', { stockQuantity: 1 })]).search(request);
    expect(result).toMatchObject({ status: 'keep', baselineScore: 50, plans: [], limited: false });
  });

  it('identifies missing required data or points instead of inventing a baseline', async () => {
    const incomplete = { ...request, components: { ...request.components, PSU: undefined } };
    expect(await service().search(incomplete)).toMatchObject({ status: 'incomplete', baselineScore: null });
    const machine = owned.map((item) => item.id === 'card' ? { ...item, benchmarkScore: null } : item);
    const result = await service([], machine).search(request);
    expect(result).toMatchObject({ status: 'incomplete', baselineScore: null });
    expect(result.reasons).toEqual(['Thiếu điểm đồ họa của card.']);
  });

  it('uses stable, bounded ranking and drops redundant second purchases', async () => {
    const gpu = part('GPU', 'better', { priceVnd: 1000, stockQuantity: 1, benchmarkScore: 70 });
    const second = part('GPU', 'same-improvement', { priceVnd: 1000, stockQuantity: 1, benchmarkScore: 70 });
    const ram = part('RAM', 'more-ram', { priceVnd: 0, stockQuantity: 1 });
    const filler = Array.from({ length: 25 }, (_, index) => part('GPU', `other-${index}`, { priceVnd: 2000, stockQuantity: 1 }));
    const result = await service([second, ram, gpu, ...filler]).search(request);
    expect(result.limited).toBe(true);
    expect(result.plans.map(({ id }) => id)).toEqual(['GPU:better', 'GPU:same-improvement']);
  });

  it('retains integrated graphics and rejects wrong slot categories', async () => {
    const machine = owned.map((item) => item.id === 'cpu' ? { ...item, igpuBenchmarkScore: 30 } : item);
    const integrated = { ...request, useIgpu: true, components: { ...request.components, GPU: undefined } };
    const result = await service([faster], machine).search(integrated);
    expect(result.baselineScore).toBe(30);
    expect(result.plans).toHaveLength(0);
    await expect(service().search({ ...request, components: { ...request.components, PSU: 'ram' } }))
      .rejects.toMatchObject({ code: 'INVALID_UPGRADE_PART' });
  });

  it('rejects duplicate and alternate representations at the HTTP boundary', () => {
    const id = 'f7edb55d-3169-4c40-9d9a-5c55b53eff9a';
    const valid = { ...request, components: { GPU: id }, addons: [] };
    expect(upgradeRequestSchema.safeParse(valid).success).toBe(true);
    expect(upgradeRequestSchema.safeParse({ ...valid, useIgpu: true }).success).toBe(false);
    expect(upgradeRequestSchema.safeParse({ ...valid, addons: [{ componentId: id, quantity: 2 }] }).success).toBe(false);
    expect(upgradeRequestSchema.safeParse({ ...valid, savedBuildId: id }).success).toBe(false);
  });
});
