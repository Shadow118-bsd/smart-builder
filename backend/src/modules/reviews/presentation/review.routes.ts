import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr, validateBody } from '../../../shared/http/validate.middleware.js';
import type { OrderVerificationPort } from '../../commerce/contracts/index.js';
import { ReviewService } from '../application/review.service.js';

const CreateReviewSchema = z
  .object({
    componentId: z.string().uuid(),
    orderId: z.string().uuid().optional(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(5).max(1000),
  })
  .strict();

const SetVisibilitySchema = z
  .object({
    isHidden: z.boolean(),
  })
  .strict();

export function createReviewsRouter(
  prisma: PrismaClient,
  orderVerification: OrderVerificationPort,
) {
  const router = Router();
  const service = new ReviewService(prisma, orderVerification);

  router.get('/summary', async (_req, res, next) => {
    try {
      const summaries = await service.getSummaries();
      return sendOk(res, { summaries });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/component/:componentId', optionalAuth, async (req, res, next) => {
    try {
      const data = await service.listForComponent(paramStr(req.params.componentId), req.actor);
      return sendOk(res, data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', requireAuth, validateBody(CreateReviewSchema), async (req, res, next) => {
    try {
      const created = await service.createReview(req.actor!, req.body);
      return sendOk(res, created, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/admin', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const limit = Number(req.query.limit) || 50;
      const items = await service.listAdminReviews(limit);
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/admin/:id/visibility',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(SetVisibilitySchema),
    async (req, res, next) => {
      try {
        const updated = await service.setVisibilityAdmin(
          req.actor!,
          paramStr(req.params.id),
          req.body.isHidden,
        );
        return sendOk(res, updated);
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}
