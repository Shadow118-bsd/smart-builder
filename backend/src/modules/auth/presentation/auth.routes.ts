// Implements: FR-009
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
    phone: z.string().trim().min(8).max(20).optional(),
    defaultAddress: z.string().trim().min(5).max(300).optional(),
  })
  .strict();

const LoginSchema = z
  .object({
    email: z.string().email(),
    password: z.string().min(1).max(128),
  })
  .strict();

const UpdateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    defaultAddress: z.string().trim().max(300).nullable().optional(),
    currentPassword: z.string().min(1).max(128).optional(),
    newPassword: z.string().min(8).max(128).optional(),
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

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const result = await service.getProfile(req.actor!.id);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/me', requireAuth, validateBody(UpdateProfileSchema), async (req, res, next) => {
    try {
      const result = await service.updateProfile(req.actor!.id, req.body);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
