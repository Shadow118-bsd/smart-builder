import { Prisma, PrismaClient } from '@prisma/client';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
import { aggregate, type Quantities } from '../../../shared/utils/core-quantity.js';
import {
  ConflictAppError,
  ForbiddenAppError,
  NotFoundAppError,
  UnprocessableAppError,
  ValidationAppError,
} from '../../../shared/errors/app-error.js';
import {
  ALL_COMPONENT_CATEGORIES,
  getCategorySlotGroup,
  type CatalogQueryPort,
  type ComponentCategory,
  type ComponentRecord,
  type CoreComponentCategory,
  type PeripheralComponentCategory,
} from '../../catalog/contracts/index.js';
import { CompatibilityEngine, type BuildAddonInput } from '../../compatibility/index.js';
import { OptimizationSolver } from '../../optimization/index.js';
import { ScoringEngine, type ObjectivePolicy, type ScoreBreakdown } from '../../scoring/index.js';
import type {
  BuildHistoryPort,
  BuildSnapshotDto,
  CompareBuildsResult,
  PriceChangeItem,
  RevalidateResult,
  SavedBuildDto,
} from '../contracts/index.js';
import {
  buildSlotSnapshots,
  toBuildDto,
  verifyConfirmationToken,
} from '../domain/snapshot-builder.js';

interface HydratedBuildParts {
  core: Partial<Record<CoreComponentCategory, ComponentRecord>>;
  addons: BuildAddonInput[];
  peripherals: ComponentRecord[];
}

function hydrateBuildSlots(
  snapshot: BuildSnapshotDto,
  currentPartsById: Map<string, ComponentRecord>,
): HydratedBuildParts {
  const core: Partial<Record<CoreComponentCategory, ComponentRecord>> = {};
  const addons: BuildAddonInput[] = [];
  const peripherals: ComponentRecord[] = [];

  for (const slot of snapshot.slots) {
    const part = currentPartsById.get(slot.componentId);
    if (!part) continue;
    const tier = slot.tier ?? getCategorySlotGroup(slot.category);
    if (tier === 'CORE') {
      const slotQty = slot.quantity === 2 ? 2 : 1;
      const qtyObj: Quantities | undefined =
        slot.category === 'RAM'
          ? { RAM: slotQty }
          : slot.category === 'SSD'
            ? { SSD: slotQty }
            : undefined;
      core[slot.category as CoreComponentCategory] = aggregate(part, qtyObj);
    } else if (tier === 'EXPANSION') {
      addons.push({ component: part, quantity: Math.max(1, slot.quantity ?? 1) });
    } else {
      peripherals.push(part);
    }
  }

  return { core, addons, peripherals };
}

function assertCoreComplete(
  core: Partial<Record<CoreComponentCategory, ComponentRecord>>,
  useIgpu: boolean,
): asserts core is Record<Exclude<CoreComponentCategory, 'GPU'>, ComponentRecord> & {
  GPU?: ComponentRecord;
} {
  const required: CoreComponentCategory[] = useIgpu
    ? ['CPU', 'MAINBOARD', 'RAM', 'PSU', 'CASE', 'COOLER', 'SSD']
    : ['CPU', 'MAINBOARD', 'RAM', 'GPU', 'PSU', 'CASE', 'COOLER', 'SSD'];
  for (const cat of required) {
    if (!core[cat]) {
      throw new NotFoundAppError('COMPONENT_NOT_FOUND', `Thiếu linh kiện cho vị trí ${cat}`);
    }
  }
}

export class HistoryService implements BuildHistoryPort {
  private readonly compatibility = new CompatibilityEngine();
  private readonly scoring = new ScoringEngine();
  private readonly solver = new OptimizationSolver(this.compatibility, this.scoring);
  private readonly audit: AuditService;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly catalog: CatalogQueryPort,
    audit?: AuditService,
  ) {
    this.audit = audit ?? new AuditService(prisma);
  }

  async createBuildSnapshot(input: {
    sessionId?: string | null;
    parentBuildId?: string | null;
    userId?: string | null;
    workloadId: string;
    objectivePolicy: ObjectivePolicy;
    useIgpu?: boolean;
    slots: Partial<Record<CoreComponentCategory, ComponentRecord | null>>;
    quantities?: Quantities;
    addons?: BuildAddonInput[];
    peripherals?: ComponentRecord[];
    scores: ScoreBreakdown;
    compatibility: ReturnType<CompatibilityEngine['evaluate']>;
  }): Promise<BuildSnapshotDto> {
    const slotSnapshots = buildSlotSnapshots(
      input.slots,
      input.addons,
      input.peripherals,
      input.quantities,
    );
    const pcTotalPriceVnd = slotSnapshots
      .filter((s) => (s.tier ?? getCategorySlotGroup(s.category)) !== 'PERIPHERAL')
      .reduce((sum, s) => sum + s.priceVnd * (s.quantity ?? 1), 0);
    const peripheralsTotalPriceVnd = slotSnapshots
      .filter((s) => (s.tier ?? getCategorySlotGroup(s.category)) === 'PERIPHERAL')
      .reduce((sum, s) => sum + s.priceVnd * (s.quantity ?? 1), 0);
    const totalPriceVnd = pcTotalPriceVnd + peripheralsTotalPriceVnd;

    const created = await this.prisma.build.create({
      data: {
        sessionId: input.sessionId ?? null,
        parentBuildId: input.parentBuildId ?? null,
        userId: input.userId ?? null,
        workloadId: input.workloadId,
        objectivePolicy: input.objectivePolicy,
        useIgpu: Boolean(input.useIgpu),
        totalPriceVnd,
        pcTotalPriceVnd,
        peripheralsTotalPriceVnd,
        isCompatible: input.compatibility.isCompatible,
        verificationStatus: input.compatibility.verificationStatus,
        checkedRulesJson: input.compatibility.checkedRules as unknown as Prisma.InputJsonValue,
        issuesJson: input.compatibility.issues as unknown as Prisma.InputJsonValue,
        warningsJson: input.compatibility.warnings as unknown as Prisma.InputJsonValue,
        scoreBreakdownJson: input.scores as unknown as Prisma.InputJsonValue,
        slotsJson: slotSnapshots as unknown as Prisma.InputJsonValue,
      },
    });
    return toBuildDto(created);
  }

  async getBuildSnapshot(buildId: string): Promise<BuildSnapshotDto> {
    const row = await this.prisma.build.findUnique({ where: { id: buildId } });
    if (!row) throw new NotFoundAppError('BUILD_NOT_FOUND', 'Không tìm thấy cấu hình yêu cầu');
    return toBuildDto(row);
  }

  async saveBuild(
    userId: string,
    buildId: string,
    input: { customName: string; notes?: string; confirmationToken?: string },
  ): Promise<SavedBuildDto> {
    const build = await this.getBuildSnapshot(buildId);

    if (build.userId && build.userId !== userId) {
      throw new ForbiddenAppError('BUILD_OWNER_MISMATCH', 'Bạn không có quyền lưu cấu hình này.');
    }
    if (input.confirmationToken !== undefined) {
      const payload = verifyConfirmationToken(input.confirmationToken);
      if (!payload || payload.buildId !== buildId || (payload.userId && payload.userId !== userId)) {
        throw new ForbiddenAppError('INVALID_CONFIRMATION', 'Mã xác nhận thao tác không hợp lệ hoặc đã hết hạn');
      }
    }

    const saved = await this.prisma.savedBuild.create({
      data: {
        userId,
        buildId: build.id,
        customName: input.customName,
        notes: input.notes ?? null,
      },
      include: { build: true },
    });

    return {
      id: saved.id,
      userId: saved.userId,
      buildId: saved.buildId,
      customName: saved.customName,
      notes: saved.notes,
      version: saved.version,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
      build: toBuildDto(saved.build),
    };
  }

  async listSavedBuilds(userId: string): Promise<SavedBuildDto[]> {
    const rows = await this.prisma.savedBuild.findMany({
      where: { userId },
      include: { build: true },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      buildId: r.buildId,
      customName: r.customName,
      notes: r.notes,
      version: r.version,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      build: toBuildDto(r.build),
    }));
  }

  async updateSavedBuild(
    userId: string,
    savedBuildId: string,
    input: { customName?: string; notes?: string | null; expectedVersion: number },
  ): Promise<SavedBuildDto> {
    const existing = await this.prisma.savedBuild.findUnique({ where: { id: savedBuildId } });
    if (!existing) throw new NotFoundAppError('SAVED_BUILD_NOT_FOUND', 'Không tìm thấy cấu hình đã lưu');
    if (existing.userId !== userId) {
      throw new ForbiddenAppError('FORBIDDEN', 'Bạn không sở hữu cấu hình này');
    }

    const updated = await this.prisma.savedBuild.updateMany({
      where: {
        id: savedBuildId,
        userId,
        version: input.expectedVersion,
      },
      data: {
        ...(input.customName !== undefined ? { customName: input.customName } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        version: { increment: 1 },
      },
    });

    if (updated.count === 0) {
      throw new ConflictAppError(
        'VERSION_CONFLICT',
        'Cấu hình vừa được cập nhật từ phiên khác. Vui lòng tải lại trước khi lưu.',
      );
    }

    const fresh = await this.prisma.savedBuild.findUniqueOrThrow({
      where: { id: savedBuildId },
      include: { build: true },
    });

    return {
      id: fresh.id,
      userId: fresh.userId,
      buildId: fresh.buildId,
      customName: fresh.customName,
      notes: fresh.notes,
      version: fresh.version,
      createdAt: fresh.createdAt.toISOString(),
      updatedAt: fresh.updatedAt.toISOString(),
      build: toBuildDto(fresh.build),
    };
  }

  async deleteSavedBuild(userId: string, savedBuildId: string): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.savedBuild.findUnique({ where: { id: savedBuildId } });
    if (!existing) throw new NotFoundAppError('SAVED_BUILD_NOT_FOUND', 'Không tìm thấy cấu hình đã lưu');
    if (existing.userId !== userId) {
      throw new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền xóa cấu hình này');
    }

    await this.prisma.savedBuild.delete({ where: { id: savedBuildId } });
    await this.audit.record({
      actorId: userId,
      actorRole: 'USER',
      action: 'SAVED_BUILD_DELETE',
      resource: `saved_build:${savedBuildId}`,
      result: 'SUCCESS',
      context: {
        buildId: existing.buildId,
        customName: existing.customName,
      },
    });
    return { deleted: true, id: savedBuildId };
  }

  async revalidateBuild(buildId: string): Promise<RevalidateResult> {
    const snapshot = await this.getBuildSnapshot(buildId);
    const ids = Array.from(new Set(snapshot.slots.map((s) => s.componentId)));
    const currentParts = await this.catalog.findComponentsByIds(ids);
    const byId = new Map(currentParts.map((p) => [p.id, p]));

    const priceChanges: PriceChangeItem[] = [];
    let currentTotalPriceVnd = 0;
    let hasOutOfStock = false;

    for (const slot of snapshot.slots) {
      const qty = Math.max(1, slot.quantity ?? 1);
      const curr = byId.get(slot.componentId);
      const newPrice = curr?.priceVnd ?? slot.priceVnd;
      const stock = curr?.stockQuantity ?? 0;
      const isAvailable = Boolean(curr && curr.isActive && stock >= qty);
      if (!isAvailable) hasOutOfStock = true;
      currentTotalPriceVnd += newPrice * qty;

      priceChanges.push({
        category: slot.category,
        tier: slot.tier ?? getCategorySlotGroup(slot.category),
        quantity: qty,
        componentId: slot.componentId,
        name: slot.name,
        oldPriceVnd: slot.priceVnd,
        newPriceVnd: newPrice,
        deltaVnd: (newPrice - slot.priceVnd) * qty,
        stockQuantity: stock,
        isAvailable,
      });
    }

    const hydrated = hydrateBuildSlots(snapshot, byId);
    const compat = this.compatibility.evaluate({
      cpu: hydrated.core.CPU,
      mainboard: hydrated.core.MAINBOARD,
      ram: hydrated.core.RAM,
      gpu: hydrated.core.GPU,
      psu: hydrated.core.PSU,
      casePart: hydrated.core.CASE,
      cooler: hydrated.core.COOLER,
      ssd: hydrated.core.SSD,
      useIgpu: snapshot.useIgpu,
      addons: hydrated.addons,
      peripherals: hydrated.peripherals,
    });

    const changedItemsCount = priceChanges.filter((p) => p.deltaVnd !== 0).length;

    return {
      buildId,
      isStillCompatible: compat.isCompatible,
      status: compat.verificationStatus,
      oldTotalPriceVnd: snapshot.totalPriceVnd,
      currentTotalPriceVnd,
      totalPriceDeltaVnd: currentTotalPriceVnd - snapshot.totalPriceVnd,
      hasPriceChanges: changedItemsCount > 0,
      changedItemsCount,
      hasOutOfStock,
      priceChanges,
      issues: compat.issues,
      warnings: compat.warnings,
    };
  }

  async compareBuilds(buildIds: string[]): Promise<CompareBuildsResult> {
    if (buildIds.length < 2 || buildIds.length > 3) {
      throw new ValidationAppError('VALIDATION_ERROR', 'Cần chọn từ 2 đến 3 cấu hình để so sánh');
    }
    const builds = await Promise.all(buildIds.map((id) => this.getBuildSnapshot(id)));

    const presentCategories = ALL_COMPONENT_CATEGORIES.filter((cat) =>
      builds.some((b) => b.slots.some((s) => s.category === cat)),
    );

    const differentCategories = presentCategories.filter((cat) => {
      const signatures = builds.map((b) =>
        b.slots
          .filter((s) => s.category === cat)
          .map((s) => `${s.componentId}x${s.quantity ?? 1}`)
          .sort()
          .join(','),
      );
      return new Set(signatures).size > 1;
    });

    const prices = builds.map((b) => b.totalPriceVnd);
    const min = Math.min(...prices);
    const max = Math.max(...prices);

    return {
      builds,
      differentCategories,
      presentCategories,
      priceRangeVnd: { min, max, delta: max - min },
      scoreComparison: builds.map((b) => ({
        buildId: b.id,
        totalPriceVnd: b.totalPriceVnd,
        pcTotalPriceVnd: b.pcTotalPriceVnd ?? b.totalPriceVnd,
        peripheralsTotalPriceVnd: b.peripheralsTotalPriceVnd ?? 0,
        useIgpu: Boolean(b.useIgpu),
        scores: b.scores,
      })),
    };
  }

  async findCompatibleReplacements(
    buildId: string,
    targetCategory: ComponentCategory,
    maxBudgetDiffVnd?: number,
  ) {
    const snapshot = await this.getBuildSnapshot(buildId);
    const ids = Array.from(new Set(snapshot.slots.map((s) => s.componentId)));
    const currentParts = await this.catalog.findComponentsByIds(ids);
    const byId = new Map(currentParts.map((p) => [p.id, p]));
    const hydrated = hydrateBuildSlots(snapshot, byId);
    const useIgpuMode = Boolean(snapshot.useIgpu);
    assertCoreComplete(hydrated.core, useIgpuMode);

    const tier = getCategorySlotGroup(targetCategory);
    const currentPart =
      tier === 'CORE'
        ? hydrated.core[targetCategory as CoreComponentCategory]
        : tier === 'EXPANSION'
          ? hydrated.addons.find((a) => a.component.category === targetCategory)?.component
          : hydrated.peripherals.find((p) => p.category === targetCategory);

    if (!currentPart) {
      throw new NotFoundAppError('COMPONENT_NOT_FOUND', `Cấu hình hiện tại không có linh kiện ở vị trí ${targetCategory}`);
    }

    const workload = await this.catalog.findWorkloadById(snapshot.workloadId);
    if (!workload) throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy workload của cấu hình');

    const candidatesPool = await this.catalog.findComponents({
      category: targetCategory,
      inStockOnly: true,
    });

    const results: Array<{
      component: ComponentRecord;
      priceDeltaVnd: number;
      compatibility: ReturnType<CompatibilityEngine['evaluate']>;
      newScores: ScoreBreakdown;
    }> = [];

    for (const candidate of candidatesPool) {
      if (candidate.id === currentPart.id) continue;
      const priceDeltaVnd = candidate.priceVnd - currentPart.priceVnd;
      if (maxBudgetDiffVnd !== undefined && priceDeltaVnd > maxBudgetDiffVnd) continue;

      const nextCore = { ...hydrated.core };
      let nextAddons = hydrated.addons;
      let nextPeripherals = hydrated.peripherals;

      if (tier === 'CORE') {
        nextCore[targetCategory as CoreComponentCategory] = candidate;
      } else if (tier === 'EXPANSION') {
        nextAddons = hydrated.addons.map((a) =>
          a.component.id === currentPart.id ? { ...a, component: candidate } : a,
        );
      } else {
        nextPeripherals = hydrated.peripherals.map((p) => (p.id === currentPart.id ? candidate : p));
      }

      const compat = this.compatibility.evaluate({
        cpu: nextCore.CPU,
        mainboard: nextCore.MAINBOARD,
        ram: nextCore.RAM,
        gpu: nextCore.GPU,
        psu: nextCore.PSU,
        casePart: nextCore.CASE,
        cooler: nextCore.COOLER,
        ssd: nextCore.SSD,
        useIgpu: snapshot.useIgpu && !nextCore.GPU,
        addons: nextAddons,
        peripherals: nextPeripherals,
      });

      if (!compat.isCompatible || compat.verificationStatus !== 'VERIFIED') continue;

      const newScores = this.scoring.score({
        cpu: nextCore.CPU!,
        mainboard: nextCore.MAINBOARD!,
        ram: nextCore.RAM!,
        gpu: nextCore.GPU ?? null,
        psu: nextCore.PSU!,
        casePart: nextCore.CASE!,
        cooler: nextCore.COOLER!,
        ssd: nextCore.SSD!,
        useIgpu: snapshot.useIgpu && !nextCore.GPU,
        addons: nextAddons,
        peripherals: nextPeripherals,
        workload,
      });

      results.push({ component: candidate, priceDeltaVnd, compatibility: compat, newScores });
    }

    results.sort((a, b) => b.newScores.sOverall - a.newScores.sOverall);

    return {
      currentPart,
      candidates: results.slice(0, 6),
    };
  }

  async reoptimizeBuild(
    buildId: string,
    input: {
      pinnedSlots?: Partial<Record<ComponentCategory, string>>;
      updatedBudgetVnd?: number;
      objectivePolicy?: ObjectivePolicy;
      useIgpu?: boolean;
      includePeripherals?: PeripheralComponentCategory[];
    },
  ) {
    const parent = await this.getBuildSnapshot(buildId);
    const workload = await this.catalog.findWorkloadById(parent.workloadId);
    if (!workload) throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy workload của cấu hình');

    const allComponents = await this.catalog.findComponents({ inStockOnly: true });
    const budgetVnd = input.updatedBudgetVnd ?? parent.totalPriceVnd;
    const objectivePolicy = input.objectivePolicy ?? parent.objectivePolicy;
    const useIgpu = input.useIgpu ?? Boolean(parent.useIgpu);

    const parentAddons = parent.slots
      .filter((s) => (s.tier ?? getCategorySlotGroup(s.category)) === 'EXPANSION')
      .map((s) => ({ componentId: s.componentId, quantity: s.quantity ?? 1 }));

    const parentPeripheralCats = Array.from(
      new Set(
        parent.slots
          .filter((s) => (s.tier ?? getCategorySlotGroup(s.category)) === 'PERIPHERAL')
          .map((s) => s.category as PeripheralComponentCategory),
      ),
    );
    const includePeripherals = input.includePeripherals ?? parentPeripheralCats;

    const top = this.solver.solve({
      components: allComponents,
      workload,
      budgetVnd,
      objectivePolicy,
      pinnedSlots: input.pinnedSlots,
      pinnedAddons: parentAddons,
      useIgpu,
      includePeripherals,
      inStockOnly: true,
      topK: 1,
    });

    const best = top[0]!;
    const slotsRecord: Partial<Record<CoreComponentCategory, ComponentRecord>> = {
      CPU: best.slots.cpu,
      MAINBOARD: best.slots.mainboard,
      RAM: best.slots.ram,
      ...(best.slots.gpu ? { GPU: best.slots.gpu } : {}),
      PSU: best.slots.psu,
      CASE: best.slots.casePart,
      COOLER: best.slots.cooler,
      SSD: best.slots.ssd,
    };

    return {
      parentBuildId: parent.id,
      draftBuild: {
        useIgpu: best.useIgpu,
        totalPriceVnd: best.totalPriceVnd,
        pcTotalPriceVnd: best.pcTotalPriceVnd,
        peripheralsTotalPriceVnd: best.peripheralsTotalPriceVnd,
        compatibility: best.compatibility,
        scores: best.scores,
        slots: slotsRecord,
        addons: best.addons,
        peripherals: best.peripherals,
      },
      comparisonWithParent: {
        priceDeltaVnd: best.totalPriceVnd - parent.totalPriceVnd,
        overallScoreDelta: Math.round((best.scores.sOverall - parent.scores.sOverall) * 100) / 100,
        perfScoreDelta: Math.round((best.scores.sPerf - parent.scores.sPerf) * 100) / 100,
      },
    };
  }

  async createCustomBuildSnapshot(input: {
    userId?: string | null;
    parentBuildId?: string | null;
    workloadId?: string;
    useIgpu?: boolean;
    componentIds: {
      cpuId: string;
      mainId: string;
      ramId: string;
      gpuId?: string | null;
      psuId: string;
      caseId: string;
      coolerId: string;
      ssdId: string;
    };
    quantities?: Quantities;
    addons?: Array<{ componentId: string; quantity: number }>;
    peripheralIds?: string[];
  }): Promise<BuildSnapshotDto> {
    // Implements: WF-004, FR-007 (Snapshot 3-tier + iGPU custom workbench build)
    const useIgpuMode = Boolean(input.useIgpu && !input.componentIds.gpuId);
    if (!useIgpuMode && !input.componentIds.gpuId) {
      throw new ValidationAppError(
        'INVALID_COMPONENT_IDS',
        'Cần chọn Card đồ họa (GPU) hoặc bật chế độ dùng đồ họa tích hợp (iGPU).',
      );
    }

    const coreIdList = Object.values(input.componentIds).filter((v): v is string => Boolean(v));
    const addonIds = (input.addons ?? []).map((a) => a.componentId);
    const peripheralIds = input.peripheralIds ?? [];
    const allIds = Array.from(new Set([...coreIdList, ...addonIds, ...peripheralIds]));
    const parts = await this.catalog.findComponentsByIds(allIds);
    const byId = new Map(parts.map((p) => [p.id, p]));

    const expected: Array<[string | null | undefined, CoreComponentCategory, boolean]> = [
      [input.componentIds.cpuId, 'CPU', true],
      [input.componentIds.mainId, 'MAINBOARD', true],
      [input.componentIds.ramId, 'RAM', true],
      [input.componentIds.gpuId, 'GPU', !useIgpuMode],
      [input.componentIds.psuId, 'PSU', true],
      [input.componentIds.caseId, 'CASE', true],
      [input.componentIds.coolerId, 'COOLER', true],
      [input.componentIds.ssdId, 'SSD', true],
    ];

    const slots: Partial<Record<CoreComponentCategory, ComponentRecord>> = {};
    for (const [id, cat, required] of expected) {
      if (!id) {
        if (required) {
          throw new NotFoundAppError('COMPONENT_NOT_FOUND', `Không tìm thấy linh kiện cho khe ${cat}`);
        }
        continue;
      }
      const part = byId.get(id);
      if (!part || !part.isActive) {
        throw new NotFoundAppError('COMPONENT_NOT_FOUND', `Không tìm thấy linh kiện cho khe ${cat}`);
      }
      if (part.category !== cat) {
        throw new ValidationAppError('INVALID_COMPONENT_IDS', `Linh kiện "${part.name}" không thuộc khe ${cat}`);
      }
      slots[cat] = part;
    }

    const resolvedAddons: BuildAddonInput[] = [];
    for (const item of input.addons ?? []) {
      const part = byId.get(item.componentId);
      if (!part || !part.isActive) {
        throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Không tìm thấy linh kiện mở rộng trong kho');
      }
      if (getCategorySlotGroup(part.category) !== 'EXPANSION') {
        throw new ValidationAppError('INVALID_COMPONENT_IDS', `Linh kiện "${part.name}" không thuộc nhóm Mở rộng nội bộ`);
      }
      resolvedAddons.push({ component: part, quantity: Math.max(1, item.quantity) });
    }

    const resolvedPeripherals: ComponentRecord[] = [];
    for (const id of peripheralIds) {
      const part = byId.get(id);
      if (!part || !part.isActive) {
        throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Không tìm thấy thiết bị ngoại vi trong kho');
      }
      if (getCategorySlotGroup(part.category) !== 'PERIPHERAL') {
        throw new ValidationAppError('INVALID_COMPONENT_IDS', `Thiết bị "${part.name}" không thuộc nhóm Ngoại vi`);
      }
      resolvedPeripherals.push(part);
    }

    const aggRam = slots.RAM ? aggregate(slots.RAM, input.quantities) : undefined;
    const aggSsd = slots.SSD ? aggregate(slots.SSD, input.quantities) : undefined;

    const compat = this.compatibility.evaluate({
      cpu: slots.CPU,
      mainboard: slots.MAINBOARD,
      ram: aggRam,
      gpu: slots.GPU ?? null,
      psu: slots.PSU,
      casePart: slots.CASE,
      cooler: slots.COOLER,
      ssd: aggSsd,
      useIgpu: useIgpuMode,
      addons: resolvedAddons,
      peripherals: resolvedPeripherals,
    });

    if (!compat.isCompatible) {
      throw new UnprocessableAppError(
        'BUILD_INCOMPATIBLE',
        'Cấu hình tự lắp còn xung đột phần cứng, không thể lưu hoặc xuất bộ máy.',
        { issues: compat.issues },
      );
    }

    const workloadId = input.workloadId ?? (useIgpuMode ? 'office_igpu' : 'gaming_2k_aaa');
    const workload =
      (await this.catalog.findWorkloadById(workloadId)) ??
      (await this.catalog.findWorkloadById('gaming_1080p'));
    if (!workload) throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy workload để chấm điểm');

    const scores = this.scoring.score({
      cpu: slots.CPU!,
      mainboard: slots.MAINBOARD!,
      ram: aggRam!,
      gpu: slots.GPU ?? null,
      psu: slots.PSU!,
      casePart: slots.CASE!,
      cooler: slots.COOLER!,
      ssd: aggSsd!,
      useIgpu: useIgpuMode,
      addons: resolvedAddons,
      peripherals: resolvedPeripherals,
      workload,
    });

    if (input.parentBuildId) {
      const parent = await this.prisma.build.findUnique({ where: { id: input.parentBuildId } });
      if (!parent) throw new NotFoundAppError('BUILD_NOT_FOUND', 'Không tìm thấy cấu hình gốc để liên kết');
    }

    return this.createBuildSnapshot({
      sessionId: null,
      parentBuildId: input.parentBuildId ?? null,
      userId: input.userId ?? null,
      workloadId: workload.id,
      objectivePolicy: 'BEST_BALANCED',
      useIgpu: useIgpuMode,
      slots,
      quantities: input.quantities,
      addons: resolvedAddons,
      peripherals: resolvedPeripherals,
      scores,
      compatibility: compat,
    });
  }

  async commitProposedReplacement(
    userId: string,
    buildId: string,
    slot: ComponentCategory,
    newComponentId: string,
    confirmationToken: string,
  ): Promise<BuildSnapshotDto> {
    const payload = verifyConfirmationToken(confirmationToken);
    if (!payload || payload.buildId !== buildId || (payload.userId && payload.userId !== userId)) {
      throw new ForbiddenAppError('INVALID_CONFIRMATION', 'Mã xác nhận thao tác không hợp lệ hoặc đã hết hạn');
    }

    const parent = await this.getBuildSnapshot(buildId);
    const ids = Array.from(new Set(parent.slots.map((s) => s.componentId)));
    const currentParts = await this.catalog.findComponentsByIds(ids);
    const byId = new Map(currentParts.map((p) => [p.id, p]));
    const hydrated = hydrateBuildSlots(parent, byId);
    const parentUseIgpu = Boolean(parent.useIgpu);
    assertCoreComplete(hydrated.core, parentUseIgpu);

    const replacement = await this.catalog.findComponentById(newComponentId);
    if (!replacement || replacement.category !== slot) {
      throw new ValidationAppError('INVALID_COMPONENT_IDS', 'Linh kiện thay thế không khớp vị trí yêu cầu');
    }

    const tier = getCategorySlotGroup(slot);
    const nextCore = { ...hydrated.core };
    let nextAddons = hydrated.addons;
    let nextPeripherals = hydrated.peripherals;

    if (tier === 'CORE') {
      nextCore[slot as CoreComponentCategory] = replacement;
    } else if (tier === 'EXPANSION') {
      const idx = hydrated.addons.findIndex((a) => a.component.category === slot);
      if (idx >= 0) {
        nextAddons = hydrated.addons.map((a, i) => (i === idx ? { ...a, component: replacement } : a));
      } else {
        nextAddons = [...hydrated.addons, { component: replacement, quantity: 1 }];
      }
    } else {
      const idx = hydrated.peripherals.findIndex((p) => p.category === slot);
      if (idx >= 0) {
        nextPeripherals = hydrated.peripherals.map((p, i) => (i === idx ? replacement : p));
      } else {
        nextPeripherals = [...hydrated.peripherals, replacement];
      }
    }

    const useIgpuMode = parentUseIgpu && !nextCore.GPU;
    const compat = this.compatibility.evaluate({
      cpu: nextCore.CPU,
      mainboard: nextCore.MAINBOARD,
      ram: nextCore.RAM,
      gpu: nextCore.GPU ?? null,
      psu: nextCore.PSU,
      casePart: nextCore.CASE,
      cooler: nextCore.COOLER,
      ssd: nextCore.SSD,
      useIgpu: useIgpuMode,
      addons: nextAddons,
      peripherals: nextPeripherals,
    });
    if (!compat.isCompatible) {
      throw new ConflictAppError('INCOMPATIBLE_REPLACEMENT', 'Linh kiện thay thế gây xung đột tương thích', compat.issues);
    }

    const workload = await this.catalog.findWorkloadById(parent.workloadId);
    if (!workload) throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy workload');

    const scores = this.scoring.score({
      cpu: nextCore.CPU!,
      mainboard: nextCore.MAINBOARD!,
      ram: nextCore.RAM!,
      gpu: nextCore.GPU ?? null,
      psu: nextCore.PSU!,
      casePart: nextCore.CASE!,
      cooler: nextCore.COOLER!,
      ssd: nextCore.SSD!,
      useIgpu: useIgpuMode,
      addons: nextAddons,
      peripherals: nextPeripherals,
      workload,
    });

    return this.createBuildSnapshot({
      sessionId: parent.sessionId,
      parentBuildId: parent.id,
      userId,
      workloadId: parent.workloadId,
      objectivePolicy: parent.objectivePolicy,
      useIgpu: useIgpuMode,
      slots: nextCore,
      addons: nextAddons,
      peripherals: nextPeripherals,
      scores,
      compatibility: compat,
    });
  }
}
