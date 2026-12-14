import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { validateBody } from '../../../shared/http/validate.middleware.js';
import { AuthService } from '../application/auth.service.js';

const RegisterSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(6).max(128),
    fullName: z.string().trim().min(2).max(100),
  })
  .strict();

const LoginSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(1).max(128),
  })
  .strict();

export function createAuthRouter(prisma: PrismaClient) {
  const router = Router();
  const service = new AuthService(prisma);

  router.post('/register', validateBody(RegisterSchema), async (req, res, next) => {
    try {
      const result = await service.register(req.body);
      return sendOk(res, result, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/login', validateBody(LoginSchema), async (req, res, next) => {
    try {
      const result = await service.login(req.body);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    return sendOk(res, { user: req.actor });
  });

  return router;
}
