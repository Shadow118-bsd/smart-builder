import { PrismaClient } from '@prisma/client';
import type { WishlistEntity } from '../domain/wishlist.entity.js';

export interface WishlistRepositoryPort {
  listByUser(userId: string): Promise<WishlistEntity[]>;
  upsert(userId: string, componentId: string): Promise<WishlistEntity>;
  remove(userId: string, componentId: string): Promise<void>;
}

export class PrismaWishlistRepository implements WishlistRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async listByUser(userId: string): Promise<WishlistEntity[]> {
    return this.prisma.wishlistItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsert(userId: string, componentId: string): Promise<WishlistEntity> {
    return this.prisma.wishlistItem.upsert({
      where: { userId_componentId: { userId, componentId } },
      update: {},
      create: { userId, componentId },
    });
  }

  async remove(userId: string, componentId: string): Promise<void> {
    await this.prisma.wishlistItem.deleteMany({
      where: { userId, componentId },
    });
  }
}
