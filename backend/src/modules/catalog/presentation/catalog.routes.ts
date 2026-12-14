import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr, validateBody, validateQuery } from '../../../shared/http/validate.middleware.js';
import { NotFoundAppError } from '../../../shared/errors/app-error.js';
import { PrismaCatalogRepository } from '../infrastructure/prisma-catalog.repository.js';
import { CatalogSourceAdapter, ImportComponentItemSchema } from '../application/catalog-source.adapter.js';
import { SpecExtractorService } from '../application/spec-extractor.service.js';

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

const CatalogQuerySchema = z.object({
  category: ComponentCategoryEnum.optional(),
  brand: z.string().optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  inStockOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  isEstimated: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  q: z.string().optional(),
});

const ExtractSpecSchema = z
  .object({
    rawSpecText: z.string().trim().min(5).max(4000),
    category: ComponentCategoryEnum,
  })
  .strict();

const UpdateComponentSchema = ImportComponentItemSchema.partial().strict();

export function createCatalogRouter(prisma: PrismaClient) {
  const router = Router();
  const repo = new PrismaCatalogRepository(prisma);
  const importer = new CatalogSourceAdapter(prisma);
  const extractor = new SpecExtractorService();

  router.get('/components', validateQuery(CatalogQuerySchema), async (req, res, next) => {
    try {
      const query = (req as typeof req & { validatedQuery: z.infer<typeof CatalogQuerySchema> })
        .validatedQuery;
      const items = await repo.findComponents(query);
      return sendOk(res, { items, total: items.length });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/components/:id', async (req, res, next) => {
    try {
      const item = await repo.findComponentById(paramStr(req.params.id));
      if (!item) throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Không tìm thấy linh kiện');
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

  // Admin Catalog Operations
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
        const updated = await prisma.component.update({
          where: { id: existing.id },
          data: req.body,
        });
        return sendOk(res, updated);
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
