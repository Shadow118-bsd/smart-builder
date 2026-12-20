import { Router } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { validateBody } from '../../../shared/http/validate.middleware.js';
import { NotFoundAppError } from '../../../shared/errors/app-error.js';
import {
  PrismaCatalogRepository,
  type ComponentRecord,
  type CoreComponentCategory,
} from '../../catalog/index.js';
import { OptimizationSolver, type CandidateBuild } from '../../optimization/index.js';
import { HistoryService } from '../../buildHistory/index.js';

const SOLVER_CACHE_TTL_MS = 15_000;
const SOLVER_CACHE_MAX_ENTRIES = 100;

function computeCatalogFingerprint(components: ComponentRecord[]): string {
  let stockSum = 0;
  let priceSum = 0;
  for (const c of components) {
    stockSum += c.stockQuantity;
    priceSum += c.priceVnd;
  }
  return `${components.length}:${stockSum}:${priceSum}`;
}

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

const GenerateSchema = z
  .object({
    budget: z.number().int().positive(),
    workloadId: z.string().trim().min(1),
    objectivePolicy: z
      .enum(['BEST_BALANCED', 'BEST_PERFORMANCE', 'BEST_VALUE', 'MIN_NOISE', 'MAX_UPGRADEABILITY'])
      .default('BEST_BALANCED'),
    useIgpu: z.boolean().optional(),
    includePeripherals: z.array(PeripheralCategoryEnum).optional(),
    pinnedSlots: z.record(AllCategoryEnum, z.string().uuid()).optional(),
    pinnedAddons: z
      .array(
        z
          .object({
            componentId: z.string().uuid(),
            quantity: z.number().int().min(1).max(12).default(1),
          })
          .strict(),
      )
      .optional(),
    pinnedPeripheralIds: z.array(z.string().uuid()).optional(),
    softPreferences: z
      .object({
        preferredBrand: z.string().trim().optional(),
        colorTheme: z.enum(['BLACK', 'WHITE', 'SILVER', 'ANY']).optional(),
      })
      .optional()
      .default({}),
  })
  .strict();

export function createRecommendationsRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const solver = new OptimizationSolver();
  const history = new HistoryService(prisma, catalog);
  const solverCache = new Map<string, { expiresAt: number; candidates: CandidateBuild[] }>();

  router.post(
    '/generate',
    optionalAuth,
    validateBody(GenerateSchema),
    async (req, res, next) => {
      try {
        const body = req.body as z.infer<typeof GenerateSchema>;
        const workload = await catalog.findWorkloadById(body.workloadId);
        if (!workload) {
          throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy mục đích sử dụng yêu cầu');
        }

        const components = await catalog.findComponents({ inStockOnly: true });
        const cacheKey = JSON.stringify({
          fp: computeCatalogFingerprint(components),
          budget: body.budget,
          workloadId: body.workloadId,
          objectivePolicy: body.objectivePolicy,
          useIgpu: body.useIgpu ?? null,
          includePeripherals: body.includePeripherals ?? null,
          pinnedSlots: body.pinnedSlots ?? null,
          pinnedAddons: body.pinnedAddons ?? null,
          pinnedPeripheralIds: body.pinnedPeripheralIds ?? null,
          softPreferences: body.softPreferences ?? null,
        });

        const now = Date.now();
        const cached = solverCache.get(cacheKey);
        let candidates: CandidateBuild[];
        if (cached && cached.expiresAt > now) {
          candidates = cached.candidates;
        } else {
          candidates = solver.solve({
            components,
            workload,
            budgetVnd: body.budget,
            objectivePolicy: body.objectivePolicy,
            softPreferences: body.softPreferences,
            useIgpu: body.useIgpu,
            includePeripherals: body.includePeripherals,
            pinnedSlots: body.pinnedSlots,
            pinnedAddons: body.pinnedAddons,
            pinnedPeripheralIds: body.pinnedPeripheralIds,
            inStockOnly: true,
            topK: 3,
          });
          if (solverCache.size >= SOLVER_CACHE_MAX_ENTRIES) {
            const firstKey = solverCache.keys().next().value;
            if (firstKey !== undefined) solverCache.delete(firstKey);
          }
          solverCache.set(cacheKey, { expiresAt: now + SOLVER_CACHE_TTL_MS, candidates });
        }

        const session = await prisma.recommendationSession.create({
          data: {
            userId: req.actor?.id ?? null,
            budgetVnd: body.budget,
            workloadId: body.workloadId,
            objectivePolicy: body.objectivePolicy,
            softPreferencesJson: body.softPreferences as Prisma.InputJsonValue,
          },
        });

        const builds = await Promise.all(
          candidates.map((cand) => {
            const slotsRecord: Partial<Record<CoreComponentCategory, ComponentRecord>> = {
              CPU: cand.slots.cpu,
              MAINBOARD: cand.slots.mainboard,
              RAM: cand.slots.ram,
              ...(cand.slots.gpu ? { GPU: cand.slots.gpu } : {}),
              PSU: cand.slots.psu,
              CASE: cand.slots.casePart,
              COOLER: cand.slots.cooler,
              SSD: cand.slots.ssd,
            };
            return history.createBuildSnapshot({
              sessionId: session.id,
              userId: req.actor?.id ?? null,
              workloadId: body.workloadId,
              objectivePolicy: body.objectivePolicy,
              useIgpu: cand.useIgpu,
              slots: slotsRecord,
              addons: cand.addons,
              peripherals: cand.peripherals,
              scores: cand.scores,
              compatibility: cand.compatibility,
            });
          }),
        );

        return sendOk(res, {
          sessionId: session.id,
          budgetSplit: candidates[0]?.budgetSplit ?? null,
          builds,
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}
