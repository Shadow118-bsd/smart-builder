import { PrismaClient } from '@prisma/client';
import { logger } from '../../../shared/infrastructure/logger.js';
import type { NotificationPort, NotifyUserInput } from '../contracts/index.js';
import {
  PrismaNotificationRepository,
  type NotificationRepositoryPort,
} from '../infrastructure/prisma-notification.repository.js';

export class NotificationService implements NotificationPort {
  private readonly repo: NotificationRepositoryPort;

  constructor(prisma: PrismaClient, repo?: NotificationRepositoryPort) {
    this.repo = repo ?? new PrismaNotificationRepository(prisma);
  }

  async notify(input: NotifyUserInput): Promise<void> {
    try {
      await this.repo.create({
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        linkPage: input.linkPage,
        linkId: input.linkId,
      });
    } catch (err) {
      logger.warn(
        {
          userId: input.userId,
          type: input.type,
          error: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
        },
        'Failed to persist user notification',
      );
    }
  }

  async listForUser(userId: string, limit = 30) {
    const safeLimit = Math.max(1, Math.min(100, limit));
    const [items, unreadCount] = await Promise.all([
      this.repo.listByUser(userId, safeLimit),
      this.repo.countUnread(userId),
    ]);
    return { items, unreadCount };
  }

  async markRead(userId: string, id: string) {
    await this.repo.markRead(userId, id);
    const unreadCount = await this.repo.countUnread(userId);
    return { read: true, unreadCount };
  }

  async markAllRead(userId: string) {
    const count = await this.repo.markAllRead(userId);
    return { markedCount: count, unreadCount: 0 };
  }
}
