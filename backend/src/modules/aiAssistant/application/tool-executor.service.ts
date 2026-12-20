// Implements: BR-007
import { ForbiddenAppError, ValidationAppError } from '../../../shared/errors/app-error.js';
import type { BuildHistoryPort } from '../../buildHistory/contracts/index.js';
import {
  getCategorySlotGroup,
  type CatalogQueryPort,
  type ComponentCategory,
  type ComponentRecord,
  type CoreComponentCategory,
  type PeripheralComponentCategory,
} from '../../catalog/contracts/index.js';
import { CompatibilityEngine, type BuildAddonInput } from '../../compatibility/index.js';
import type { ObjectivePolicy } from '../../scoring/index.js';
import type { ToolName } from '../contracts/index.js';
import { isAllowedTool, TOOL_REGISTRY } from '../domain/tool-registry.js';

export interface ToolExecutionContext {
  userId?: string;
}

export class ToolExecutorService {
  private readonly compatibility = new CompatibilityEngine();

  constructor(
    private readonly history: BuildHistoryPort,
    private readonly catalog: CatalogQueryPort,
  ) {}

  async execute(rawToolName: string, rawArgs: unknown, ctx: ToolExecutionContext) {
    if (!isAllowedTool(rawToolName)) {
      throw new ForbiddenAppError('TOOL_NOT_ALLOWED', `Công cụ "${rawToolName}" không nằm trong danh mục cho phép`);
    }

    const def = TOOL_REGISTRY[rawToolName];
    const parsed = def.schema.safeParse(rawArgs);
    if (!parsed.success) {
      throw new ValidationAppError('INVALID_TOOL_ARGS', `Tham số công cụ ${rawToolName} không hợp lệ`, parsed.error.issues);
    }

    const args = parsed.data as Record<string, unknown>;

    // Enforce READ ownership check on non-public builds
    if (typeof args.buildId === 'string') {
      const snap = await this.history.getBuildSnapshot(args.buildId);
      if (!snap.isPublic && snap.userId !== ctx.userId) {
        throw new ForbiddenAppError('FORBIDDEN', 'Bạn không có quyền truy cập cấu hình này');
      }
    }

    switch (rawToolName as ToolName) {
      case 'getBuildSnapshot':
        return {
          tool: rawToolName,
          tier: def.tier,
          data: await this.history.getBuildSnapshot(args.buildId as string),
        };

      case 'getBuildEvaluation': {
        const snap = await this.history.getBuildSnapshot(args.buildId as string);
        return {
          tool: rawToolName,
          tier: def.tier,
          data: {
            scores: snap.scores,
            checkedRules: snap.checkedRules,
            warnings: snap.warnings,
            issues: snap.issues,
            verificationStatus: snap.verificationStatus,
          },
        };
      }

      case 'revalidateBuild':
        return {
          tool: rawToolName,
          tier: def.tier,
          data: await this.history.revalidateBuild(args.buildId as string),
        };

      case 'checkComponentReplacement': {
        const snap = await this.history.getBuildSnapshot(args.buildId as string);
        const parts = await this.catalog.findComponentsByIds(snap.slots.map((s) => s.componentId));
        const partMap = new Map(parts.map((p) => [p.id, p]));
        const newPart = await this.catalog.findComponentById(args.componentId as string);
        if (!newPart) {
          throw new ValidationAppError('INVALID_COMPONENT_IDS', 'Linh kiện thay thế không tồn tại');
        }

        const coreByCat = new Map<CoreComponentCategory, ComponentRecord>();
        const addons: BuildAddonInput[] = [];
        const peripherals: ComponentRecord[] = [];

        for (const s of snap.slots) {
          const part = partMap.get(s.componentId);
          if (!part) continue;
          const tier = s.tier ?? getCategorySlotGroup(s.category);
          if (tier === 'CORE') {
            coreByCat.set(s.category as CoreComponentCategory, part);
          } else if (tier === 'EXPANSION') {
            addons.push({ component: part, quantity: Math.max(1, s.quantity ?? 1) });
          } else {
            peripherals.push(part);
          }
        }

        const slot = args.slot as ComponentCategory;
        const targetTier = getCategorySlotGroup(slot);
        if (targetTier === 'CORE') {
          coreByCat.set(slot as CoreComponentCategory, newPart);
        } else if (targetTier === 'EXPANSION') {
          const existingIdx = addons.findIndex((a) => a.component.category === slot);
          if (existingIdx >= 0) {
            addons[existingIdx] = { component: newPart, quantity: addons[existingIdx]!.quantity };
          } else {
            addons.push({ component: newPart, quantity: 1 });
          }
        } else {
          const existingIdx = peripherals.findIndex((p) => p.category === slot);
          if (existingIdx >= 0) {
            peripherals[existingIdx] = newPart;
          } else {
            peripherals.push(newPart);
          }
        }

        const useIgpu = Boolean(snap.useIgpu && !coreByCat.get('GPU'));
        const compat = this.compatibility.evaluate({
          cpu: coreByCat.get('CPU'),
          mainboard: coreByCat.get('MAINBOARD'),
          ram: coreByCat.get('RAM'),
          gpu: coreByCat.get('GPU'),
          psu: coreByCat.get('PSU'),
          casePart: coreByCat.get('CASE'),
          cooler: coreByCat.get('COOLER'),
          ssd: coreByCat.get('SSD'),
          useIgpu,
          addons,
          peripherals,
        });

        const newTotalPriceVnd =
          [...coreByCat.values()].reduce((sum, p) => sum + p.priceVnd, 0) +
          addons.reduce((sum, a) => sum + a.component.priceVnd * a.quantity, 0) +
          peripherals.reduce((sum, p) => sum + p.priceVnd, 0);

        return {
          tool: rawToolName,
          tier: def.tier,
          data: {
            valid: compat.isCompatible,
            verificationStatus: compat.verificationStatus,
            newTotalPriceVnd,
            issues: compat.issues.map((i) => i.message),
            warnings: compat.warnings.map((w) => w.message),
          },
        };
      }

      case 'findCompatibleReplacements':
        return {
          tool: rawToolName,
          tier: def.tier,
          data: await this.history.findCompatibleReplacements(
            args.buildId as string,
            args.targetSlot as ComponentCategory,
            args.maxBudgetDiffVnd as number | undefined,
          ),
        };

      case 'reoptimizeBuild':
        return {
          tool: rawToolName,
          tier: def.tier,
          data: await this.history.reoptimizeBuild(args.buildId as string, {
            pinnedSlots: args.pinnedSlots as Partial<Record<ComponentCategory, string>> | undefined,
            updatedBudgetVnd: args.updatedBudgetVnd as number | undefined,
            objectivePolicy: args.objectivePolicy as ObjectivePolicy | undefined,
            useIgpu: args.useIgpu as boolean | undefined,
            includePeripherals: args.includePeripherals as PeripheralComponentCategory[] | undefined,
          }),
        };

      case 'compareBuilds':
        return {
          tool: rawToolName,
          tier: def.tier,
          data: await this.history.compareBuilds(args.buildIds as string[]),
        };
    }
  }
}
