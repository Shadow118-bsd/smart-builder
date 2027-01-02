import http from 'node:http';
import { env } from './shared/infrastructure/env.js';
import { logger } from './shared/infrastructure/logger.js';
import { prisma } from './shared/infrastructure/prisma.js';
import { PrismaCatalogRepository } from './modules/catalog/index.js';
import { startVietQrExpiryWorker } from './modules/commerce/index.js';
import { NotificationService } from './modules/notifications/index.js';
import { VoucherService } from './modules/promotions/index.js';
import { createApp } from './app.js';

let shuttingDown = false;
const app = createApp({
  prisma,
  isShuttingDown: () => shuttingDown,
});

const server = http.createServer(app);
const vietQrWorker =
  env.NODE_ENV !== 'test'
    ? startVietQrExpiryWorker(prisma, new PrismaCatalogRepository(prisma), {
        vouchers: new VoucherService(prisma),
        notifications: new NotificationService(prisma),
      })
    : null;

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Smart PC Builder API listening');
});

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown initiated');
  vietQrWorker?.stop();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
