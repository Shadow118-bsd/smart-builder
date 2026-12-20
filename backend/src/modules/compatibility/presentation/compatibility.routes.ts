import { quantitiesSchema, aggregate } from '../../../shared/utils/core-quantity.js';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ValidationAppError } from '../../../shared/errors/app-error.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { validateBody } from '../../../shared/http/validate.middleware.js';
import {
  getCategorySlotGroup,
  type CatalogQueryPort,
  type CoreComponentCategory,
} from '../../catalog/contracts/index.js';
import { PrismaCatalogRepository } from '../../catalog/index.js';
import { ScoringEngine } from '../../scoring/index.js';
import { CompatibilityEngine } from '../domain/compatibility-engine.js';

const CheckCompatibilitySchema = z
  .object({
    componentIds: z
      .object({
        cpuId: z.string().uuid().optional(),
        mainId: z.string().uuid().optional(),
        ramId: z.string().uuid().optional(),
        gpuId: z.string().uuid().nullable().optional(),
        psuId: z.string().uuid().optional(),
        caseId: z.string().uuid().optional(),
        coolerId: z.string().uuid().optional(),
        ssdId: z.string().uuid().optional(),
      })
      .strict(),
    quantities: quantitiesSchema.optional(),
    useIgpu: z.boolean().optional(),
    addons: z
      .array(
        z
          .object({
            componentId: z.string().uuid(),
            quantity: z.number().int().min(1).max(12).default(1),
          })
          .strict(),
      )
      .optional(),
    peripheralIds: z.array(z.string().uuid()).optional(),
    workloadId: z.string().optional(),
  })
  .strict();

export interface CompatibilityRouterDeps {
  catalog?: CatalogQueryPort;
  engine?: CompatibilityEngine;
  scoring?: ScoringEngine;
}

// Implements: FR-007, BR-001, BR-002
export function createCompatibilityRouter(prisma: PrismaClient, deps?: CompatibilityRouterDeps) {
  const router = Router();
  const catalog = deps?.catalog ?? new PrismaCatalogRepository(prisma);
  const engine = deps?.engine ?? new CompatibilityEngine();
  const scoring = deps?.scoring ?? new ScoringEngine();

  router.post('/check', validateBody(CheckCompatibilitySchema), async (req, res, next) => {
    try {
      const { componentIds, quantities, useIgpu, addons = [], peripheralIds = [], workloadId } =
        req.body as z.infer<typeof CheckCompatibilitySchema>;

      const uniquePeripheralIds = Array.from(new Set(peripheralIds));
      const mergedAddonQty = new Map<string, number>();
      for (const item of addons) {
        const nextQty = (mergedAddonQty.get(item.componentId) ?? 0) + item.quantity;
        if (nextQty > 12) {
          throw new ValidationAppError(
            'INVALID_COMPONENT_IDS',
            'Số lượng linh kiện mở rộng tối đa là 12 mỗi loại',
          );
        }
        mergedAddonQty.set(item.componentId, nextQty);
      }

      const coreIds = Object.values(componentIds).filter((v): v is string => Boolean(v));
      const addonIds = Array.from(mergedAddonQty.keys());
      const ids = Array.from(new Set([...coreIds, ...addonIds, ...uniquePeripheralIds]));
      if (ids.length === 0) {
        throw new ValidationAppError('INVALID_COMPONENT_IDS', 'Cần chọn ít nhất 1 linh kiện để kiểm tra');
      }
      const parts = await catalog.findComponentsByIds(ids);
      const byId = new Map(parts.map((p) => [p.id, p]));

      const missingIds = ids.filter((id) => !byId.has(id));
      if (missingIds.length > 0) {
        throw new ValidationAppError('INVALID_COMPONENT_IDS', 'Một số mã linh kiện không tồn tại', {
          missingIds,
        });
      }

      const assertCoreCategory = (id: string | null | undefined, expected: CoreComponentCategory) => {
        if (!id) return undefined;
        const part = byId.get(id)!;
        if (part.category !== expected) {
          throw new ValidationAppError(
            'INVALID_COMPONENT_IDS',
            `Linh kiện "${part.name}" không thuộc khe ${expected}`,
          );
        }
        return part;
      };

      const cpu = assertCoreCategory(componentIds.cpuId, 'CPU');
      const mainboard = assertCoreCategory(componentIds.mainId, 'MAINBOARD');
      const rawRam = assertCoreCategory(componentIds.ramId, 'RAM');
      const ram = rawRam ? aggregate(rawRam, quantities) : undefined;
      const gpu = assertCoreCategory(componentIds.gpuId, 'GPU');
      const psu = assertCoreCategory(componentIds.psuId, 'PSU');
      const casePart = assertCoreCategory(componentIds.caseId, 'CASE');
      const cooler = assertCoreCategory(componentIds.coolerId, 'COOLER');
      const rawSsd = assertCoreCategory(componentIds.ssdId, 'SSD');
      const ssd = rawSsd ? aggregate(rawSsd, quantities) : undefined;

      const resolvedAddons = Array.from(mergedAddonQty.entries()).map(([componentId, quantity]) => {
        const part = byId.get(componentId)!;
        if (getCategorySlotGroup(part.category) !== 'EXPANSION') {
          throw new ValidationAppError(
            'INVALID_COMPONENT_IDS',
            `Linh kiện "${part.name}" không thuộc nhóm Mở rộng nội bộ`,
          );
        }
        return { component: part, quantity };
      });

      const resolvedPeripherals = uniquePeripheralIds.map((id) => {
        const part = byId.get(id)!;
        if (getCategorySlotGroup(part.category) !== 'PERIPHERAL') {
          throw new ValidationAppError(
            'INVALID_COMPONENT_IDS',
            `Thiết bị "${part.name}" không thuộc nhóm Ngoại vi`,
          );
        }
        return part;
      });

      const compatibility = engine.evaluate({
        cpu,
        mainboard,
        ram,
        gpu,
        psu,
        casePart,
        cooler,
        ssd,
        useIgpu,
        addons: resolvedAddons,
        peripherals: resolvedPeripherals,
      });

      const corePriceVnd = [cpu, mainboard, ram, gpu, psu, casePart, cooler, ssd]
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .reduce((sum, p) => sum + p.priceVnd, 0);
      const addonsPriceVnd = resolvedAddons.reduce(
        (sum, a) => sum + a.component.priceVnd * a.quantity,
        0,
      );
      const peripheralsTotalPriceVnd = resolvedPeripherals.reduce((sum, p) => sum + p.priceVnd, 0);
      const pcTotalPriceVnd = corePriceVnd + addonsPriceVnd;
      const totalPriceVnd = pcTotalPriceVnd + peripheralsTotalPriceVnd;

      let scores = null;
      const wl =
        (await catalog.findWorkloadById(workloadId ?? 'gaming_1080p')) ??
        (await catalog.findWorkloadById('gaming_1080p'));
      if (wl) {
        scores = scoring.evaluatePartial({
          cpu,
          mainboard,
          ram,
          gpu,
          psu,
          casePart,
          cooler,
          ssd,
          useIgpu,
          addons: resolvedAddons,
          peripherals: resolvedPeripherals,
          workload: wl,
        });
      }

      const filledCoreCount =
        [cpu, mainboard, ram, psu, casePart, cooler, ssd].filter(Boolean).length +
        (gpu || useIgpu ? 1 : 0);

      return sendOk(res, {
        ...compatibility,
        totalPriceVnd,
        pcTotalPriceVnd,
        peripheralsTotalPriceVnd,
        filledSlotsCount: filledCoreCount,
        scores,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
