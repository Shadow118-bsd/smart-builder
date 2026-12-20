import { Router } from 'express';
import { sendOk } from '../../shared/http/api-response.js';
import { validateBody } from '../../shared/http/validate.middleware.js';
import { UpgradeService } from './application/upgrade.service.js';
import { upgradeRequestSchema } from './contracts/index.js';

export function createUpgradeRouter(service: UpgradeService) {
  const router = Router();
  router.post('/search', validateBody(upgradeRequestSchema), async (req, res, next) => {
    try {
      return sendOk(res, await service.search(req.body));
    } catch (error) {
      return next(error);
    }
  });
  return router;
}

export { UpgradeService };
