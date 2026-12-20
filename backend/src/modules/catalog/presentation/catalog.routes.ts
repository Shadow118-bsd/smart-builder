import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr, validateBody, validateQuery } from '../../../shared/http/validate.middleware.js';
import { NotFoundAppError } from '../../../shared/errors/app-error.js';
import { logger } from '../../../shared/infrastructure/logger.js';
import { getCategorySlotGroup } from '../contracts/index.js';
import { PrismaCatalogRepository } from '../infrastructure/prisma-catalog.repository.js';
import { CatalogSourceAdapter, ImportComponentItemSchema } from '../application/catalog-source.adapter.js';
import { SpecExtractorService } from '../application/spec-extractor.service.js';
import { BenchmarkResolverService } from '../domain/benchmark-resolver.service.js';

const ComponentCategoryEnum = z.enum([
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

const SlotGroupEnum = z.enum(['CORE', 'EXPANSION', 'PERIPHERAL']);

const BooleanQueryParam = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

const CatalogQuerySchema = z
  .object({
    category: ComponentCategoryEnum.optional(),
    slotGroup: SlotGroupEnum.optional(),
    tier: SlotGroupEnum.optional(),
    brand: z.string().trim().max(80).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    inStockOnly: BooleanQueryParam,
    includeInactive: BooleanQueryParam,
    specVerified: BooleanQueryParam,
    isEstimated: BooleanQueryParam,
    q: z.string().trim().max(120).optional(),
  })
  .refine(
    (d) => d.minPrice === undefined || d.maxPrice === undefined || d.minPrice <= d.maxPrice,
    { message: 'minPrice không được lớn hơn maxPrice', path: ['minPrice'] },
  );

const ExtractSpecSchema = z
  .object({
    rawSpecText: z.string().trim().min(5).max(4000),
    category: ComponentCategoryEnum,
  })
  .strict();

const UpdateComponentSchema = ImportComponentItemSchema.partial()
  .extend({
    isActive: z.boolean().optional(),
  })
  .strict();

function emitCatalogAudit(
  actor: { id: string; email: string; role: string } | undefined,
  action: 'CATALOG_CREATE' | 'CATALOG_UPDATE' | 'CATALOG_SOFT_DELETE' | 'CATALOG_BULK_IMPORT',
  resource: string,
  context: Record<string, unknown>,
) {
  logger.info(
    {
      audit: true,
      actor: actor ? { id: actor.id, role: actor.role } : { id: 'anonymous', role: 'UNKNOWN' },
      action,
      resource,
      timestamp: new Date().toISOString(),
      result: 'SUCCESS',
      context,
    },
    'Catalog audit event',
  );
}

export function createCatalogRouter(prisma: PrismaClient) {
  const router = Router();
  const repo = new PrismaCatalogRepository(prisma);
  const importer = new CatalogSourceAdapter(prisma);
  const extractor = new SpecExtractorService();
  const benchmarkResolver = new BenchmarkResolverService();

  // Implements: FR-001
  router.get('/components', optionalAuth, validateQuery(CatalogQuerySchema), async (req, res, next) => {
    try {
      const query = (req as typeof req & { validatedQuery: z.infer<typeof CatalogQuerySchema> })
        .validatedQuery;
      const isAdmin = req.actor?.role === 'ADMIN';
      const items = await repo.findComponents({
        ...query,
        includeInactive: isAdmin ? query.includeInactive : false,
      });
      return sendOk(res, { items, total: items.length });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/components/:id', optionalAuth, async (req, res, next) => {
    try {
      const item = await repo.findComponentById(paramStr(req.params.id));
      const isAdmin = req.actor?.role === 'ADMIN';
      if (!item || (!item.isActive && !isAdmin)) {
        throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Không tìm thấy linh kiện');
      }
      return sendOk(res, item);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/workloads', async (_req, res, next) => {
    try {
      const workloads = await repo.listWorkloads();
      return sendOk(res, { items: workloads });
    } catch (err) {
      return next(err);
    }
  });

  // Admin Catalog Operations (FR-006)
  router.post(
    '/components',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(ImportComponentItemSchema),
    async (req, res, next) => {
      try {
        const result = await importer.importBatch({
          sourceName: 'Admin Manual',
          items: [req.body],
        });
        emitCatalogAudit(req.actor, 'CATALOG_CREATE', `component:${req.body.externalSku}`, {
          category: req.body.category,
          created: result.created,
          updated: result.updated,
        });
        return sendOk(res, result, 201);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch(
    '/components/:id',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(UpdateComponentSchema),
    async (req, res, next) => {
      try {
        const existing = await repo.findComponentById(paramStr(req.params.id));
        if (!existing) throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Không tìm thấy linh kiện');

        const rawPatch = req.body as z.infer<typeof UpdateComponentSchema>;
        const nextCategory = rawPatch.category ?? existing.category;
        const patch: Record<string, unknown> = rawPatch.category
          ? { ...rawPatch, slotGroup: getCategorySlotGroup(rawPatch.category) }
          : { ...rawPatch };

        const nameChanged = rawPatch.name !== undefined && rawPatch.name !== existing.name;
        const categoryChanged =
          rawPatch.category !== undefined && rawPatch.category !== existing.category;
        const priceChanged =
          rawPatch.priceVnd !== undefined && rawPatch.priceVnd !== existing.priceVnd;
        const shouldAutoResolve =
          (nextCategory === 'CPU' || nextCategory === 'GPU') &&
          rawPatch.benchmarkScore === undefined &&
          (existing.benchmarkScore === null ||
            nameChanged ||
            categoryChanged ||
            (existing.isEstimated && priceChanged));

        if (shouldAutoResolve) {
          const peerRows = await repo.findComponents({ category: nextCategory, isEstimated: false });
          const peers = peerRows.filter((p) => p.id !== existing.id);
          const resolved = benchmarkResolver.resolve(
            {
              name: rawPatch.name ?? existing.name,
              category: nextCategory,
              priceVnd: rawPatch.priceVnd ?? existing.priceVnd,
              hasIntegratedGpu: rawPatch.hasIntegratedGpu ?? existing.hasIntegratedGpu,
            },
            peers,
          );
          patch.benchmarkScore = resolved.benchmarkScore;
          patch.benchmarkSource = resolved.benchmarkSource;
          patch.benchmarkVersion = resolved.benchmarkVersion;
          patch.isEstimated = resolved.isEstimated;
          patch.estimationMethod = resolved.estimationMethod;
          patch.referenceComponentId = resolved.referenceComponentId;
          if (
            nextCategory === 'CPU' &&
            rawPatch.igpuBenchmarkScore === undefined &&
            existing.igpuBenchmarkScore == null &&
            resolved.igpuBenchmarkScore != null
          ) {
            patch.igpuBenchmarkScore = resolved.igpuBenchmarkScore;
          }
        }

        const updated = await repo.updateComponent(existing.id, patch);
        emitCatalogAudit(req.actor, 'CATALOG_UPDATE', `component:${existing.id}`, {
          fields: Object.keys(patch),
        });
        return sendOk(res, updated);
      } catch (err) {
        return next(err);
      }
    },
  );

  // Soft-delete only to preserve historical references in builds and order_items (FR-006 / BR-006)
  router.delete(
    '/components/:id',
    requireAuth,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const existing = await repo.findComponentById(paramStr(req.params.id));
        if (!existing) throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Không tìm thấy linh kiện');

        const updated = await repo.softDeleteComponent(existing.id);
        emitCatalogAudit(req.actor, 'CATALOG_SOFT_DELETE', `component:${existing.id}`, {
          externalSku: existing.externalSku,
        });
        return sendOk(res, { id: updated.id, isActive: updated.isActive });
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/import',
    requireAuth,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const result = await importer.importBatch(req.body);
        emitCatalogAudit(req.actor, 'CATALOG_BULK_IMPORT', 'catalog:batch', {
          sourceName: result.sourceName,
          totalProcessed: result.totalProcessed,
          created: result.created,
          updated: result.updated,
        });
        return sendOk(res, result);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.post(
    '/extract-spec',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(ExtractSpecSchema),
    async (req, res, next) => {
      try {
        const { rawSpecText, category } = req.body as z.infer<typeof ExtractSpecSchema>;
        const result = await extractor.extract(rawSpecText, category);
        return sendOk(res, result);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}
