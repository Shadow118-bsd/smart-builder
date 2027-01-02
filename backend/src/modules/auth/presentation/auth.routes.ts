// Implements: FR-009
import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../../shared/http/auth.middleware.js';
import { sendOk } from '../../../shared/http/api-response.js';
import { createRateLimiter } from '../../../shared/http/rate-limit.middleware.js';
import { paramStr, validateBody } from '../../../shared/http/validate.middleware.js';
import type { UserOrderStatsPort } from '../../commerce/contracts/index.js';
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

const ForgotPasswordSchema = z
  .object({
    email: z.string().email('Email không hợp lệ'),
  })
  .strict();

const ResetPasswordSchema = z
  .object({
    email: z.string().email('Email không hợp lệ'),
    otp: z.string().trim().regex(/^\d{6}$/, 'Mã xác thực gồm đúng 6 chữ số'),
    newPassword: z.string().min(6, 'Mật khẩu mới cần tối thiểu 6 ký tự').max(128),
  })
  .strict();

const CreateAddressSchema = z
  .object({
    label: z.string().trim().max(40).optional(),
    recipientName: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(8).max(20),
    address: z.string().trim().min(5).max(300),
    isDefault: z.boolean().optional(),
  })
  .strict();

const UpdateAddressSchema = CreateAddressSchema.partial().strict();

const LockUserSchema = z
  .object({
    isLocked: z.boolean(),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export function createAuthRouter(
  prisma: PrismaClient,
  deps: { orderStats?: UserOrderStatsPort } = {},
) {
  const router = Router();
  const service = new AuthService(prisma, { orderStats: deps.orderStats });

  const authRateLimit = createRateLimiter({
    bucket: 'auth-sensitive',
    windowMs: 15 * 60_000,
    maxRequests: 20,
    message: 'Bạn đã gửi quá nhiều yêu cầu xác thực, vui lòng thử lại sau ít phút.',
  });

  router.post('/register', authRateLimit, validateBody(RegisterSchema), async (req, res, next) => {
    try {
      const result = await service.register(req.body);
      return sendOk(res, result, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/login', authRateLimit, validateBody(LoginSchema), async (req, res, next) => {
    try {
      const result = await service.login(req.body);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/forgot-password', authRateLimit, validateBody(ForgotPasswordSchema), async (req, res, next) => {
    try {
      const result = await service.requestPasswordReset(req.body.email);
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reset-password', authRateLimit, validateBody(ResetPasswordSchema), async (req, res, next) => {
    try {
      const result = await service.confirmPasswordReset(req.body);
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

  // --- Address Book ---
  router.get('/addresses', requireAuth, async (req, res, next) => {
    try {
      const items = await service.listAddresses(req.actor!.id);
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/addresses', requireAuth, validateBody(CreateAddressSchema), async (req, res, next) => {
    try {
      const created = await service.createAddress(req.actor!.id, req.body);
      return sendOk(res, created, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/addresses/:id', requireAuth, validateBody(UpdateAddressSchema), async (req, res, next) => {
    try {
      const updated = await service.updateAddress(req.actor!.id, paramStr(req.params.id), req.body);
      return sendOk(res, updated);
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/addresses/:id', requireAuth, async (req, res, next) => {
    try {
      const result = await service.deleteAddress(req.actor!.id, paramStr(req.params.id));
      return sendOk(res, result);
    } catch (err) {
      return next(err);
    }
  });

  // --- Admin Users Management ---
  router.get('/admin/users', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const items = await service.listUsersAdmin(q);
      return sendOk(res, { items });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/admin/users/:id/lock',
    requireAuth,
    requireRole('ADMIN'),
    validateBody(LockUserSchema),
    async (req, res, next) => {
      try {
        const updated = await service.setUserLockedAdmin(
          req.actor!,
          paramStr(req.params.id),
          req.body.isLocked,
          req.body.reason,
        );
        return sendOk(res, { user: updated });
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
}
