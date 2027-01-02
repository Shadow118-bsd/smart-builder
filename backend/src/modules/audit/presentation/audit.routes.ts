import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { AuditQueryService } from '../application/audit-query.service.js';

export function createAuditRouter(prisma: PrismaClient) {
  const router = Router();
  const service = new AuditQueryService(prisma);

  router.get('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const data = await service.listLogs({
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        actorRole: typeof req.query.actorRole === 'string' ? req.query.actorRole : undefined,
        result: typeof req.query.result === 'string' ? req.query.result : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      return sendOk(res, data);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
