import { PrismaClient } from '@prisma/client';
import { NotFoundAppError } from '../../../shared/errors/app-error.js';
import type { CatalogQueryPort } from '../../catalog/contracts/index.js';
import {
  PrismaWishlistRepository,
  type WishlistRepositoryPort,
} from '../infrastructure/prisma-wishlist.repository.js';

export class WishlistService {
  private readonly repo: WishlistRepositoryPort;

  constructor(
    prisma: PrismaClient,
    private readonly catalog: CatalogQueryPort,
    repo?: WishlistRepositoryPort,
  ) {
    this.repo = repo ?? new PrismaWishlistRepository(prisma);
  }

  async list(userId: string) {
    const rows = await this.repo.listByUser(userId);
    const parts = await this.catalog.findComponentsByIds(rows.map((r) => r.componentId));
    const partMap = new Map(parts.map((p) => [p.id, p]));

    const items = rows
      .map((r) => {
        const component = partMap.get(r.componentId);
        if (!component || !component.isActive) return null;
        return {
          id: r.id,
          componentId: r.componentId,
          createdAt: r.createdAt,
          component,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return {
      componentIds: items.map((i) => i.componentId),
      items,
    };
  }

  async add(userId: string, componentId: string) {
    const part = await this.catalog.findComponentById(componentId);
    if (!part || !part.isActive) {
      throw new NotFoundAppError('COMPONENT_NOT_FOUND', 'Linh kiện không tồn tại hoặc đã ngừng kinh doanh');
    }
    await this.repo.upsert(userId, componentId);
    return this.list(userId);
  }

  async remove(userId: string, componentId: string) {
    await this.repo.remove(userId, componentId);
    return this.list(userId);
  }
}
