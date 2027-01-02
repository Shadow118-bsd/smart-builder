import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { PrismaClient } from '@prisma/client';
import { env } from './shared/infrastructure/env.js';
import { logger } from './shared/infrastructure/logger.js';
import { createAccountLockGuard } from './shared/http/auth.middleware.js';
import { errorMiddleware } from './shared/http/error.middleware.js';
import { createAuthRouter } from './modules/auth/index.js';
import { createCatalogRouter, PrismaCatalogRepository } from './modules/catalog/index.js';
import { createCompatibilityRouter } from './modules/compatibility/index.js';
import { createRecommendationsRouter } from './modules/requirement/index.js';
import { createBuildsRouter } from './modules/buildHistory/index.js';
import {
  createAdminOrdersRouter,
  createCartRouter,
  createOrdersRouter,
  createWebhooksRouter,
  PrismaOrderQueryRepository,
} from './modules/commerce/index.js';
import { createAiAssistantRouter } from './modules/aiAssistant/index.js';
import { createVouchersRouter, VoucherService } from './modules/promotions/index.js';
import { createReviewsRouter } from './modules/reviews/index.js';
import { createWishlistRouter } from './modules/wishlist/index.js';
import { createNotificationsRouter, NotificationService } from './modules/notifications/index.js';
import { createAuditRouter } from './modules/audit/index.js';

export interface AppOptions {
  prisma: PrismaClient;
  isShuttingDown?: () => boolean;
}

export function createApp({ prisma, isShuttingDown }: AppOptions) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger }));

  app.get('/health', (_req, res) => {
    if (isShuttingDown?.()) {
      return res.status(503).json({ status: 'shutting_down' });
    }
    return res.status(200).json({ status: 'ok', service: 'smart-pc-builder-api' });
  });

  // Reject any authenticated request from a locked user account
  app.use('/api', createAccountLockGuard(prisma));

  // Cross-module Ports wired exclusively at the Composition Root (Clean Architecture DIP)
  const catalogRepo = new PrismaCatalogRepository(prisma);
  const orderQueryRepo = new PrismaOrderQueryRepository(prisma);
  const voucherService = new VoucherService(prisma);
  const notificationService = new NotificationService(prisma);
  const commerceDeps = {
    vouchers: voucherService,
    notifications: notificationService,
  };

  app.use('/api/auth', createAuthRouter(prisma, { orderStats: orderQueryRepo }));
  app.use('/api/catalog', createCatalogRouter(prisma));
  app.use('/api/compatibility', createCompatibilityRouter(prisma));
  app.use('/api/recommendations', createRecommendationsRouter(prisma));
  app.use('/api/builds', createBuildsRouter(prisma));
  app.use('/api/cart', createCartRouter(prisma, commerceDeps));
  app.use('/api/orders', createOrdersRouter(prisma, commerceDeps));
  app.use('/api/admin/orders', createAdminOrdersRouter(prisma, commerceDeps));
  app.use('/api/webhooks', createWebhooksRouter(prisma, commerceDeps));
  app.use('/api/assistant', createAiAssistantRouter(prisma));
  app.use('/api/vouchers', createVouchersRouter(prisma));
  app.use('/api/reviews', createReviewsRouter(prisma, orderQueryRepo));
  app.use('/api/wishlist', createWishlistRouter(prisma, catalogRepo));
  app.use('/api/notifications', createNotificationsRouter(prisma));
  app.use('/api/admin/audit-logs', createAuditRouter(prisma));

  app.use(errorMiddleware);
  return app;
}
