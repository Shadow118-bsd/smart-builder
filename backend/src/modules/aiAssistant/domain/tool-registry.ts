import { z } from 'zod';
import type { ToolName, ToolTier } from '../contracts/index.js';

const CategoryEnum = z.enum(['CPU', 'MAINBOARD', 'RAM', 'GPU', 'PSU', 'CASE', 'COOLER', 'SSD']);
const ObjectiveEnum = z.enum([
  'BEST_BALANCED',
  'BEST_PERFORMANCE',
  'BEST_VALUE',
  'MIN_NOISE',
  'MAX_UPGRADEABILITY',
]);

export interface ToolDefinition {
  name: ToolName;
  tier: ToolTier;
  description: string;
  schema: z.ZodTypeAny;
}

export const TOOL_REGISTRY: Record<ToolName, ToolDefinition> = {
  getBuildSnapshot: {
    name: 'getBuildSnapshot',
    tier: 'READ',
    description: 'Đọc snapshot 8 linh kiện, giá và ruleVersion của cấu hình.',
    schema: z.object({ buildId: z.string().uuid() }).strict(),
  },
  getBuildEvaluation: {
    name: 'getBuildEvaluation',
    tier: 'READ',
    description: 'Lấy bảng điểm, danh sách tiêu chuẩn đã kiểm tra và cảnh báo của cấu hình.',
    schema: z.object({ buildId: z.string().uuid() }).strict(),
  },
  revalidateBuild: {
    name: 'revalidateBuild',
    tier: 'READ',
    description: 'Kiểm tra lại cấu hình theo giá, tồn kho và luật R1–R7 hiện tại.',
    schema: z.object({ buildId: z.string().uuid() }).strict(),
  },
  checkComponentReplacement: {
    name: 'checkComponentReplacement',
    tier: 'READ',
    description: 'Thử thay 1 linh kiện lẻ vào cấu hình để kiểm tra R1–R7 và giá mới.',
    schema: z
      .object({
        buildId: z.string().uuid(),
        slot: CategoryEnum,
        componentId: z.string().uuid(),
      })
      .strict(),
  },
  findCompatibleReplacements: {
    name: 'findCompatibleReplacements',
    tier: 'PROPOSE',
    description: 'Tìm danh sách ứng viên thay thế tương thích và trong mức chênh lệch ngân sách.',
    schema: z
      .object({
        buildId: z.string().uuid(),
        targetSlot: CategoryEnum,
        maxBudgetDiffVnd: z.number().int().optional(),
      })
      .strict(),
  },
  reoptimizeBuild: {
    name: 'reoptimizeBuild',
    tier: 'PROPOSE',
    description: 'Chạy bộ tối ưu tìm bản nháp cấu hình mới theo mục tiêu/ngân sách mới.',
    schema: z
      .object({
        buildId: z.string().uuid(),
        updatedBudgetVnd: z.number().int().positive().optional(),
        objectivePolicy: ObjectiveEnum.optional(),
        pinnedSlots: z.record(CategoryEnum, z.string().uuid()).optional(),
      })
      .strict(),
  },
  compareBuilds: {
    name: 'compareBuilds',
    tier: 'READ',
    description: 'So sánh chênh lệch giá, điểm số và linh kiện khác nhau giữa 2-3 cấu hình.',
    schema: z.object({ buildIds: z.array(z.string().uuid()).min(2).max(3) }).strict(),
  },
};

export function isAllowedTool(name: string): name is ToolName {
  return Object.prototype.hasOwnProperty.call(TOOL_REGISTRY, name);
}
