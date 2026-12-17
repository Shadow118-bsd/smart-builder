import { quantitiesSchema } from '../../../shared/utils/core-quantity.js';
import { z } from 'zod';

const uuid = z.string().uuid();
export const upgradeSlots = ['CPU', 'MAINBOARD', 'RAM', 'GPU', 'PSU', 'CASE', 'COOLER', 'SSD'] as const;
export const upgradeRequestSchema = z.object({
  components: z.object({
    CPU: uuid.optional(), MAINBOARD: uuid.optional(), RAM: uuid.optional(), GPU: uuid.optional(),
    PSU: uuid.optional(), CASE: uuid.optional(), COOLER: uuid.optional(), SSD: uuid.optional(),
  }).strict(),
  useIgpu: z.boolean(),
  addons: z.array(z.object({ componentId: uuid, quantity: z.number().int().min(1).max(12) }).strict()).max(24),
  peripheralIds: z.array(uuid).max(16),
  workload: z.enum(['gaming', 'office', 'gaming_2k_aaa', 'video_editing_4k', 'web_dev_docker', 'storage', 'ai', 'design', 'vm', 'multitask']),
  quantities: quantitiesSchema.optional(),
  addSlots: z.array(z.enum(['RAM','SSD','GPU'])).max(3).optional(),
  budgetVnd: z.number().int().positive().max(1_000_000_000),
  lockedSlots: z.array(z.enum(upgradeSlots)).max(upgradeSlots.length),
  allowedCompanions: z.array(z.enum(['PSU', 'MAINBOARD'])).max(2),
}).strict().superRefine((input, ctx) => {
  if (input.useIgpu && input.components.GPU) {
    ctx.addIssue({ code: 'custom', path: ['components', 'GPU'], message: 'Máy dùng đồ họa tích hợp không có card rời trong cấu hình này.' });
  }
  const identifiers = [
    ...Object.values(input.components), ...input.addons.map((x) => x.componentId), ...input.peripheralIds,
  ].filter(Boolean);
  if (new Set(identifiers).size !== identifiers.length) {
    ctx.addIssue({ code: 'custom', message: 'Mỗi mã linh kiện chỉ xuất hiện một lần. Dùng số lượng cho linh kiện mở rộng.' });
  }
});

export type UpgradeRequest = z.infer<typeof upgradeRequestSchema>;
export type UpgradeSlot = typeof upgradeSlots[number];
export interface UpgradePart {
  id: string;
  name: string;
  category: string;
  quantity: number;
}
export interface UpgradePlan {
  id: string;
  kept: UpgradePart[];
  changes: Array<{ slot: UpgradeSlot; addition?: boolean; from: UpgradePart | null; to: UpgradePart; priceVnd: number }>;
  costVnd: number;
  scoreBefore: number;
  scoreAfter: number;
  gain: number;
  warnings: string[];
  comparison: Array<{ label: string; before: string; after: string }>;
  badges: string[];
  verdict: string;
  rankingReason: string;
}
export interface UpgradeResult {
  status: 'found' | 'incomplete' | 'blocked' | 'keep';
  baselineScore: number | null;
  plans: UpgradePlan[];
  reasons: string[];
  limited: boolean;
  analysis?: string[];
  suggestions?: Array<{ label: string; budget?: number; unlock?: UpgradeSlot; allow?: 'PSU' | 'MAINBOARD' }>;
}
