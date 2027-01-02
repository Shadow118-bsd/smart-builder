import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { paramStr } from '../../../shared/http/validate.middleware.js';
import { NotificationService } from '../application/notification.service.js';

export function createNotificationsRouter(prisma: PrismaClient) {
  const router = Router();
  const service = new NotificationService(prisma);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const limit = Number(req.query.limit) || 30;
      const result = await service.listForUser(req.actor!.id, limit);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/read-all', requireAuth, async (req, res, next) => {
    try {
      const result = await service.markAllRead(req.actor!.id);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id/read', requireAuth, async (req, res, next) => {
    try {
      const result = await service.markRead(req.actor!.id, paramStr(req.params.id));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
