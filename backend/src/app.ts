import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { PrismaClient } from '@prisma/client';
import { env } from './shared/infrastructure/env.js';
import { logger } from './shared/infrastructure/logger.js';
import { errorMiddleware } from './shared/http/error.middleware.js';
import { createAuthRouter } from './modules/auth/index.js';
import { createCatalogRouter } from './modules/catalog/index.js';
import { createCompatibilityRouter } from './modules/compatibility/presentation/compatibility.routes.js';
import { createRecommendationsRouter } from './modules/requirement/presentation/recommendations.routes.js';
import { createBuildsRouter } from './modules/buildHistory/index.js';
import {
  createAdminOrdersRouter,
  createCartRouter,
  createOrdersRouter,
  createWebhooksRouter,
} from './modules/commerce/index.js';
import { createAiAssistantRouter } from './modules/aiAssistant/index.js';
import { createUpgradeRouter, UpgradeService } from './modules/upgrade/index.js';
import { PrismaCatalogRepository } from './modules/catalog/index.js';
import { CompatibilityEngine } from './modules/compatibility/index.js';
import { ScoringEngine } from './modules/scoring/index.js';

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

  app.use('/api/auth', createAuthRouter(prisma));
  app.use('/api/catalog', createCatalogRouter(prisma));
  app.use('/api/compatibility', createCompatibilityRouter(prisma));
  app.use('/api/recommendations', createRecommendationsRouter(prisma));
  app.use('/api/builds', createBuildsRouter(prisma));
  app.use('/api/cart', createCartRouter(prisma));
  app.use('/api/orders', createOrdersRouter(prisma));
  app.use('/api/admin/orders', createAdminOrdersRouter(prisma));
  app.use('/api/webhooks', createWebhooksRouter(prisma));
  app.use('/api/assistant', createAiAssistantRouter(prisma));
  const compatibility = new CompatibilityEngine();
  const scoring = new ScoringEngine();
  app.use('/api/upgrades', createUpgradeRouter(new UpgradeService(
    new PrismaCatalogRepository(prisma),
    (build) => compatibility.evaluate(build),
    (build) => scoring.score(build),
  )));

  app.use(errorMiddleware);
  return app;
}
