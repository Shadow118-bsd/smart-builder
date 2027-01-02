import { PrismaClient } from '@prisma/client';
import type { NotificationEntity } from '../domain/notification.entity.js';

export interface NotificationRepositoryPort {
  listByUser(userId: string, limit: number): Promise<NotificationEntity[]>;
  countUnread(userId: string): Promise<number>;
  create(data: {
    userId: string;
    type: string;
    title: string;
    message: string;
    linkPage?: string;
    linkId?: string;
  }): Promise<NotificationEntity | null>;
  markRead(userId: string, id: string): Promise<number>;
  markAllRead(userId: string): Promise<number>;
}

export class PrismaNotificationRepository implements NotificationRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async listByUser(userId: string, limit: number): Promise<NotificationEntity[]> {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, isRead: false },
    });
  }

  async create(data: {
    userId: string;
    type: string;
    title: string;
    message: string;
    linkPage?: string;
    linkId?: string;
  }): Promise<NotificationEntity | null> {
    const model = (this.prisma as unknown as { notification?: PrismaClient['notification'] }).notification;
    if (!model || typeof model.create !== 'function') {
      return null;
    }
    return model.create({
      data: {
        userId: data.userId,
        type: data.type,
        title: data.title,
        message: data.message,
        linkPage: data.linkPage ?? null,
        linkId: data.linkId ?? null,
      },
    });
  }

  async markRead(userId: string, id: string): Promise<number> {
    const res = await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true },
    });
    return res.count;
  }

  async markAllRead(userId: string): Promise<number> {
    const res = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return res.count;
  }
}
