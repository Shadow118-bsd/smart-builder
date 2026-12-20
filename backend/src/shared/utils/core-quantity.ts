import { z } from 'zod';

export const quantitiesSchema = z.object({
  RAM: z.union([z.literal(1), z.literal(2)]).optional(),
  SSD: z.union([z.literal(1), z.literal(2)]).optional(),
}).strict();
export type Quantities = z.infer<typeof quantitiesSchema>;

// Aggregate for scoring and compatibility only. Snapshots keep unit prices.
export function aggregate<T extends { category: string; priceVnd: number; ramSticks?: number | null;
  ramCapacityGb?: number | null; ssdCapacityGb?: number | null }>(part: T, quantities?: Quantities): T {
  if (part.category === 'RAM' && quantities?.RAM === 2) return { ...part, priceVnd: part.priceVnd * 2,
    ramSticks: part.ramSticks && part.ramSticks * 2, ramCapacityGb: part.ramCapacityGb && part.ramCapacityGb * 2 };
  if (part.category === 'SSD' && quantities?.SSD === 2) return { ...part, priceVnd: part.priceVnd * 2,
    ssdCapacityGb: part.ssdCapacityGb && part.ssdCapacityGb * 2 };
  return part;
}
