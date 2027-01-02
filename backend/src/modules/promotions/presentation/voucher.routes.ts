import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { createRateLimiter } from '../../../shared/http/rate-limit.middleware.js';
import { paramStr, validateBody } from '../../../shared/http/validate.middleware.js';
import { VoucherService } from '../application/voucher.service.js';

const ValidateVoucherSchema = z
  .object({
    code: z.string().trim().min(2).max(40),
    subtotalVnd: z.number().int().nonnegative(),
  })
  .strict();

const CreateVoucherSchema = z
  .object({
    code: z.string().trim().min(3).max(32),
    description: z.string().trim().min(3).max(240),
    discountType: z.enum(['PERCENT', 'FIXED_AMOUNT']),
    discountValue: z.number().int().positive(),
    minOrderVnd: z.number().int().nonnegative().optional(),
    maxDiscountVnd: z.number().int().positive().nullable().optional(),
    usageLimit: z.number().int().positive().optional(),
    perUserLimit: z.number().int().positive().optional(),
    startsAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

const UpdateVoucherSchema = CreateVoucherSchema.omit({ code: true }).partial().strict();

export function createVouchersRouter(prisma: PrismaClient) {
  const router = Router();
  const service = new VoucherService(prisma);

  const voucherCheckLimit = createRateLimiter({
    bucket: 'voucher-validate',
    windowMs: 5 * 60_000,
    maxRequests: 30,
  });

  router.get('/public', async (_req, res, next) => {
    try {
      const items = await service.listPublicVouchers();
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/validate',
    requireAuth,
    voucherCheckLimit,
    validateBody(ValidateVoucherSchema),
    async (req, res, next) => {
      try {
        const result = await service.validateForOrder(
          req.body.code,
          req.body.subtotalVnd,
          req.actor!.id,
        );
        return sendOk(res, result);
      } catch (err) {
        return next(err);
      }
    },
  );

  // Admin CRUD
  router.get('/admin', requireAuth, requireRole('ADMIN'), async (_req, res, next) => {
    try {
      const items = await service.listAdminVouchers();
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/admin',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(CreateVoucherSchema),
    async (req, res, next) => {
      try {
        const created = await service.createVoucherAdmin(req.actor!, req.body);
        return sendOk(res, created, 201);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.patch(
    '/admin/:id',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(UpdateVoucherSchema),
    async (req, res, next) => {
      try {
        const updated = await service.updateVoucherAdmin(
          req.actor!,
          paramStr(req.params.id),
          req.body,
        );
        return sendOk(res, updated);
      } catch (err) {
        return next(err);
      }
    },
  );

  router.delete('/admin/:id', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const result = await service.deleteVoucherAdmin(req.actor!, paramStr(req.params.id));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
