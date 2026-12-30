import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr, validateBody, validateQuery } from '../../../shared/http/validate.middleware.js';
import { NotFoundAppError, ValidationAppError } from '../../../shared/errors/app-error.js';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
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

const CreateWorkloadSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9_-]{1,47}$/, 'Mã nhu cầu chỉ gồm chữ thường, số, _ hoặc - (2–48 ký tự)'),
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().min(2).max(300),
    alphaCpu: z.number().min(0.05).max(0.95),
    betaPerf: z.number().min(0).max(1),
    betaFit: z.number().min(0).max(1),
    betaValue: z.number().min(0).max(1),
    minRamGb: z.number().int().min(4).max(256),
    minVramGb: z.number().int().min(0).max(48),
    minSsdGb: z.number().int().min(128).max(8000),
  })
  .strict()
  .refine(
    (d) => {
      const sum = d.betaPerf + d.betaFit + d.betaValue;
      return sum >= 0.95 && sum <= 1.05;
    },
    { message: 'Tổng trọng số betaPerf + betaFit + betaValue phải xấp xỉ 1.00 (0.95–1.05)', path: ['betaPerf'] },
  );

const UpdateWorkloadSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().min(2).max(300).optional(),
    alphaCpu: z.number().min(0.05).max(0.95).optional(),
    betaPerf: z.number().min(0).max(1).optional(),
    betaFit: z.number().min(0).max(1).optional(),
    betaValue: z.number().min(0).max(1).optional(),
    minRamGb: z.number().int().min(4).max(256).optional(),
    minVramGb: z.number().int().min(0).max(48).optional(),
    minSsdGb: z.number().int().min(128).max(8000).optional(),
  })
  .strict();

function emitCatalogAudit(
  audit: AuditService,
  actor: { id: string; email: string; role: string } | undefined,
  action:
    | 'CATALOG_CREATE'
    | 'CATALOG_UPDATE'
    | 'CATALOG_SOFT_DELETE'
    | 'CATALOG_BULK_IMPORT'
    | 'WORKLOAD_CREATE'
    | 'WORKLOAD_UPDATE'
    | 'WORKLOAD_DELETE',
  resource: string,
  context: Record<string, unknown>,
) {
  void audit.record({
    actorId: actor?.id ?? 'anonymous',
    actorRole: actor?.role ?? 'UNKNOWN',
    action,
    resource,
    result: 'SUCCESS',
    context,
  });
}

export function createCatalogRouter(prisma: PrismaClient) {
  const router = Router();
  const repo = new PrismaCatalogRepository(prisma);
  const importer = new CatalogSourceAdapter(prisma);
  const extractor = new SpecExtractorService();
  const benchmarkResolver = new BenchmarkResolverService();
  const audit = new AuditService(prisma);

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

  // Admin Workload CRUD (Dynamic workloads — no hardcoded frontend labels)
  router.post(
    '/workloads',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(CreateWorkloadSchema),
    async (req, res, next) => {
      try {
        const created = await repo.createWorkload(req.body);
        emitCatalogAudit(audit, req.actor, 'WORKLOAD_CREATE', `workload:${created.id}`, {
          name: created.name,
        });
        return sendOk(res, created, 201);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch(
    '/workloads/:id',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(UpdateWorkloadSchema),
    async (req, res, next) => {
      try {
        const id = paramStr(req.params.id);
        const existing = await repo.findWorkloadById(id);
        if (!existing) throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy nhu cầu sử dụng');

        const patch = req.body as z.infer<typeof UpdateWorkloadSchema>;
        const nextSum =
          (patch.betaPerf ?? existing.betaPerf) +
          (patch.betaFit ?? existing.betaFit) +
          (patch.betaValue ?? existing.betaValue);
        if (nextSum < 0.95 || nextSum > 1.05) {
          throw new ValidationAppError(
            'INVALID_WEIGHT_SUM',
            'Tổng trọng số betaPerf + betaFit + betaValue phải xấp xỉ 1.00 (0.95–1.05)',
          );
        }

        const updated = await repo.updateWorkload(id, patch);
        emitCatalogAudit(audit, req.actor, 'WORKLOAD_UPDATE', `workload:${id}`, {
          fields: Object.keys(patch),
        });
        return sendOk(res, updated);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.delete(
    '/workloads/:id',
    requireAuth,
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const id = paramStr(req.params.id);
        const existing = await repo.findWorkloadById(id);
        if (!existing) throw new NotFoundAppError('WORKLOAD_NOT_FOUND', 'Không tìm thấy nhu cầu sử dụng');

        const result = await repo.deleteWorkload(id);
        emitCatalogAudit(audit, req.actor, 'WORKLOAD_DELETE', `workload:${id}`, {
          name: existing.name,
        });
        return sendOk(res, result);
      } catch (err) {
        return next(err);
      }
    },
  );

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
        emitCatalogAudit(audit, req.actor, 'CATALOG_CREATE', `component:${req.body.externalSku}`, {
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
        const hasProfileOverride = rawPatch.benchmarkProfile !== undefined;
        const shouldAutoResolve =
          (nextCategory === 'CPU' || nextCategory === 'GPU') &&
          (hasProfileOverride ||
            (rawPatch.benchmarkScore === undefined &&
              (existing.benchmarkScore === null ||
                nameChanged ||
                categoryChanged ||
                (existing.isEstimated && priceChanged))));

        if (rawPatch.benchmarkProfile !== undefined) {
          patch.benchmarkProfileJson = rawPatch.benchmarkProfile;
          delete patch.benchmarkProfile;
        }

        if (shouldAutoResolve) {
          const peerRows = await repo.findComponents({ category: nextCategory, isEstimated: false });
          const peers = peerRows.filter((p) => p.id !== existing.id);
          const resolved = benchmarkResolver.resolve(
            {
              name: rawPatch.name ?? existing.name,
              brand: rawPatch.brand ?? existing.brand,
              category: nextCategory,
              priceVnd: rawPatch.priceVnd ?? existing.priceVnd,
              vramGb: rawPatch.vramGb ?? existing.vramGb,
              tdpWatts: rawPatch.tdpWatts ?? existing.tdpWatts,
              hasIntegratedGpu: rawPatch.hasIntegratedGpu ?? existing.hasIntegratedGpu,
              overrideProfile: rawPatch.benchmarkProfile ?? null,
            },
            peers,
          );
          patch.benchmarkScore = resolved.benchmarkScore;
          patch.benchmarkSource = resolved.benchmarkSource;
          patch.benchmarkVersion = resolved.benchmarkVersion;
          if (resolved.benchmarkProfile) {
            patch.benchmarkProfileJson = resolved.benchmarkProfile;
          }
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
        emitCatalogAudit(audit, req.actor, 'CATALOG_UPDATE', `component:${existing.id}`, {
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
        emitCatalogAudit(audit, req.actor, 'CATALOG_SOFT_DELETE', `component:${existing.id}`, {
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
        emitCatalogAudit(audit, req.actor, 'CATALOG_BULK_IMPORT', 'catalog:batch', {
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
