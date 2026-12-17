import { quantitiesSchema, aggregate } from '../../../shared/utils/core-quantity.js';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ValidationAppError } from '../../../shared/errors/app-error.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { validateBody } from '../../../shared/http/validate.middleware.js';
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

export function createCompatibilityRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const engine = new CompatibilityEngine();
  const scoring = new ScoringEngine();

  router.post('/check', validateBody(CheckCompatibilitySchema), async (req, res, next) => {
    try {
      const { componentIds, quantities, useIgpu, addons = [], peripheralIds = [], workloadId } =
        req.body as z.infer<typeof CheckCompatibilitySchema>;
      const coreIds = Object.values(componentIds).filter((v): v is string => Boolean(v));
      const addonIds = addons.map((a) => a.componentId);
      const ids = Array.from(new Set([...coreIds, ...addonIds, ...peripheralIds]));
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

      const cpu = componentIds.cpuId ? byId.get(componentIds.cpuId) : undefined;
      const mainboard = componentIds.mainId ? byId.get(componentIds.mainId) : undefined;
      const ram = componentIds.ramId ? aggregate(byId.get(componentIds.ramId)!, quantities) : undefined;
      const gpu = componentIds.gpuId ? byId.get(componentIds.gpuId) : undefined;
      const psu = componentIds.psuId ? byId.get(componentIds.psuId) : undefined;
      const casePart = componentIds.caseId ? byId.get(componentIds.caseId) : undefined;
      const cooler = componentIds.coolerId ? byId.get(componentIds.coolerId) : undefined;
      const ssd = componentIds.ssdId ? aggregate(byId.get(componentIds.ssdId)!, quantities) : undefined;
      const resolvedAddons = addons
        .map((a) => ({ component: byId.get(a.componentId)!, quantity: a.quantity }))
        .filter((a) => Boolean(a.component));
      const resolvedPeripherals = peripheralIds
        .map((id) => byId.get(id)!)
        .filter(Boolean);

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
