import { ForbiddenAppError, ValidationAppError } from '../../../shared/errors/app-error.js';
import type { BuildHistoryPort } from '../../buildHistory/contracts/index.js';
import type { CatalogQueryPort, ComponentCategory } from '../../catalog/contracts/index.js';
import { CompatibilityEngine } from '../../compatibility/index.js';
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
        const byCat = new Map(parts.map((p) => [p.category, p]));
        const newPart = await this.catalog.findComponentById(args.componentId as string);
        if (!newPart) {
          throw new ValidationAppError('INVALID_COMPONENT_IDS', 'Linh kiện thay thế không tồn tại');
        }
        const slot = args.slot as ComponentCategory;
        byCat.set(slot, newPart);
        const compat = this.compatibility.evaluate({
          cpu: byCat.get('CPU'),
          mainboard: byCat.get('MAINBOARD'),
          ram: byCat.get('RAM'),
          gpu: byCat.get('GPU'),
          psu: byCat.get('PSU'),
          casePart: byCat.get('CASE'),
          cooler: byCat.get('COOLER'),
          ssd: byCat.get('SSD'),
        });
        const newTotalPriceVnd = [...byCat.values()].reduce((sum, p) => sum + p.priceVnd, 0);
        return {
          tool: rawToolName,
          tier: def.tier,
          data: {
            valid: compat.isCompatible,
            verificationStatus: compat.verificationStatus,
            newTotalPriceVnd,
            issues: compat.issues.map((i) => i.message),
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
