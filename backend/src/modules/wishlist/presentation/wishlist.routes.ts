import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr } from '../../../shared/http/validate.middleware.js';
import type { CatalogQueryPort } from '../../catalog/contracts/index.js';
import { WishlistService } from '../application/wishlist.service.js';

export function createWishlistRouter(prisma: PrismaClient, catalog: CatalogQueryPort) {
  const router = Router();
  const service = new WishlistService(prisma, catalog);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await service.list(req.actor!.id);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/:componentId', requireAuth, async (req, res, next) => {
    try {
      const result = await service.add(req.actor!.id, paramStr(req.params.componentId));
      return sendOk(res, result, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:componentId', requireAuth, async (req, res, next) => {
    try {
      const result = await service.remove(req.actor!.id, paramStr(req.params.componentId));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
