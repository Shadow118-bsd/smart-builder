// Implements: BR-007
import { z } from 'zod';
import type { ToolName, ToolTier } from '../contracts/index.js';

const AllCategoryEnum = z.enum([
  'CPU',
  'MAINBOARD',
  'RAM',
  'GPU',
  'PSU',
  'CASE',
  'COOLER',
  'SSD',
  'HDD',
  'CASE_FAN',
  'EXPANSION_CARD',
  'MONITOR',
  'KEYBOARD',
  'MOUSE',
  'AUDIO',
]);

const PeripheralCategoryEnum = z.enum(['MONITOR', 'KEYBOARD', 'MOUSE', 'AUDIO']);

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
    description: 'Đọc snapshot linh kiện 3 tầng (Lõi PC, Mở rộng, Ngoại vi), giá và trạng thái tương thích.',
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
    description: 'Kiểm tra lại cấu hình theo giá, tồn kho và toàn bộ quy tắc tương thích hiện tại.',
    schema: z.object({ buildId: z.string().uuid() }).strict(),
  },
  checkComponentReplacement: {
    name: 'checkComponentReplacement',
    tier: 'READ',
    description: 'Thử thay 1 linh kiện lẻ vào cấu hình 3 tầng để kiểm tra tương thích và giá mới.',
    schema: z
      .object({
        buildId: z.string().uuid(),
        slot: AllCategoryEnum,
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
        targetSlot: AllCategoryEnum,
        maxBudgetDiffVnd: z.number().int().optional(),
      })
      .strict(),
  },
  reoptimizeBuild: {
    name: 'reoptimizeBuild',
    tier: 'PROPOSE',
    description: 'Chạy bộ tối ưu tìm bản nháp cấu hình mới theo mục tiêu, ngân sách, iGPU hoặc màn hình.',
    schema: z
      .object({
        buildId: z.string().uuid(),
        updatedBudgetVnd: z.number().int().positive().optional(),
        objectivePolicy: ObjectiveEnum.optional(),
        pinnedSlots: z.record(AllCategoryEnum, z.string().uuid()).optional(),
        useIgpu: z.boolean().optional(),
        includePeripherals: z.array(PeripheralCategoryEnum).optional(),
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
