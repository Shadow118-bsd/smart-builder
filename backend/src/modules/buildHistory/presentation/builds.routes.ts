import { quantitiesSchema } from '../../../shared/utils/core-quantity.js';
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth, requireAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr, validateBody } from '../../../shared/http/validate.middleware.js';
import { PrismaCatalogRepository } from '../../catalog/index.js';
import { HistoryService } from '../application/history.service.js';

const SaveBuildSchema = z
  .object({
    customName: z.string().trim().min(2).max(120),
    notes: z.string().trim().max(500).optional(),
    confirmationToken: z.string().optional(),
  })
  .strict();

const UpdateSavedBuildSchema = z
  .object({
    customName: z.string().trim().min(2).max(120).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    expectedVersion: z.number().int().positive(),
  })
  .strict();

const CompareSchema = z
  .object({
    buildIds: z.array(z.string().uuid()).min(2).max(3),
  })
  .strict();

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

const ReoptimizeSchema = z
  .object({
    updatedBudgetVnd: z.number().int().positive().optional(),
    objectivePolicy: z
      .enum(['BEST_BALANCED', 'BEST_PERFORMANCE', 'BEST_VALUE', 'MIN_NOISE', 'MAX_UPGRADEABILITY'])
      .optional(),
    useIgpu: z.boolean().optional(),
    includePeripherals: z.array(PeripheralCategoryEnum).optional(),
    pinnedSlots: z.record(AllCategoryEnum, z.string().uuid()).optional(),
  })
  .strict();

const ApplyProposalSchema = z
  .object({
    slot: AllCategoryEnum,
    componentId: z.string().uuid(),
    confirmationToken: z.string().min(10),
  })
  .strict();

const CustomBuildSchema = z
  .object({
    quantities: quantitiesSchema.optional(),
    useIgpu: z.boolean().optional(),
    componentIds: z
      .object({
        cpuId: z.string().uuid(),
        mainId: z.string().uuid(),
        ramId: z.string().uuid(),
        gpuId: z.string().uuid().nullable().optional(),
        psuId: z.string().uuid(),
        caseId: z.string().uuid(),
        coolerId: z.string().uuid(),
        ssdId: z.string().uuid(),
      })
      .strict(),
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
    parentBuildId: z.string().uuid().optional(),
  })
  .strict();

export function createBuildsRouter(prisma: PrismaClient) {
  const router = Router();
  const catalog = new PrismaCatalogRepository(prisma);
  const history = new HistoryService(prisma, catalog);

  router.get('/saved', requireAuth, async (req, res, next) => {
    try {
      const items = await history.listSavedBuilds(req.actor!.id);
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/saved/:savedId',
    requireAuth,
    validateBody(UpdateSavedBuildSchema),
    async (req, res, next) => {
      try {
        const updated = await history.updateSavedBuild(req.actor!.id, paramStr(req.params.savedId), req.body);
        return sendOk(res, updated);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.delete('/saved/:savedId', requireAuth, async (req, res, next) => {
    try {
      const result = await history.deleteSavedBuild(req.actor!.id, paramStr(req.params.savedId));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/compare', validateBody(CompareSchema), async (req, res, next) => {
    try {
      const result = await history.compareBuilds(req.body.buildIds);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/custom', optionalAuth, validateBody(CustomBuildSchema), async (req, res, next) => {
    try {
      const created = await history.createCustomBuildSnapshot({
        userId: req.actor?.id ?? null,
        ...req.body,
      });
      return sendOk(res, created, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const build = await history.getBuildSnapshot(paramStr(req.params.id));
      return sendOk(res, build);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/save', requireAuth, validateBody(SaveBuildSchema), async (req, res, next) => {
    try {
      const saved = await history.saveBuild(req.actor!.id, paramStr(req.params.id), req.body);
      return sendOk(res, saved, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:id/revalidate', async (req, res, next) => {
    try {
      const result = await history.revalidateBuild(paramStr(req.params.id));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/:id/reoptimize',
    optionalAuth,
    validateBody(ReoptimizeSchema),
    async (req, res, next) => {
      try {
        const parent = await history.getBuildSnapshot(paramStr(req.params.id));
        const draft = await history.reoptimizeBuild(parent.id, req.body);
        const committed = await history.createBuildSnapshot({
          sessionId: parent.sessionId,
          parentBuildId: parent.id,
          userId: req.actor?.id ?? null,
          workloadId: parent.workloadId,
          objectivePolicy: req.body.objectivePolicy ?? parent.objectivePolicy,
          useIgpu: draft.draftBuild.useIgpu,
          slots: draft.draftBuild.slots,
          addons: draft.draftBuild.addons,
          peripherals: draft.draftBuild.peripherals,
          scores: draft.draftBuild.scores,
          compatibility: draft.draftBuild.compatibility,
        });
        return sendOk(res, {
          parentBuildId: parent.id,
          build: committed,
          comparisonWithParent: draft.comparisonWithParent,
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/:id/apply-proposal',
    requireAuth,
    validateBody(ApplyProposalSchema),
    async (req, res, next) => {
      try {
        const { slot, componentId, confirmationToken } = req.body as z.infer<typeof ApplyProposalSchema>;
        const childBuild = await history.commitProposedReplacement(
          req.actor!.id,
          paramStr(req.params.id),
          slot,
          componentId,
          confirmationToken,
        );
        return sendOk(res, childBuild, 201);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}
