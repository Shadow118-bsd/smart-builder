import { PrismaClient } from '@prisma/client';
import type { ComponentReviewSummary } from '../contracts/index.js';
import type { ProductReviewEntity } from '../domain/review-policy.js';

export interface ReviewRepositoryPort {
  listByComponent(componentId: string, includeHidden: boolean): Promise<ProductReviewEntity[]>;
  listAllAdmin(limit: number): Promise<ProductReviewEntity[]>;
  findById(id: string): Promise<ProductReviewEntity | null>;
  create(data: {
    componentId: string;
    userId: string;
    orderId: string;
    authorName: string;
    rating: number;
    comment: string;
  }): Promise<ProductReviewEntity>;
  setHidden(id: string, isHidden: boolean): Promise<ProductReviewEntity>;
  aggregateSummaries(componentIds?: string[]): Promise<Record<string, ComponentReviewSummary>>;
}

export class PrismaReviewRepository implements ReviewRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async listByComponent(componentId: string, includeHidden: boolean): Promise<ProductReviewEntity[]> {
    return this.prisma.productReview.findMany({
      where: {
        componentId,
        ...(includeHidden ? {} : { isHidden: false }),
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listAllAdmin(limit: number): Promise<ProductReviewEntity[]> {
    return this.prisma.productReview.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async findById(id: string): Promise<ProductReviewEntity | null> {
    return this.prisma.productReview.findUnique({ where: { id } });
  }

  async create(data: {
    componentId: string;
    userId: string;
    orderId: string;
    authorName: string;
    rating: number;
    comment: string;
  }): Promise<ProductReviewEntity> {
    return this.prisma.productReview.create({ data });
  }

  async setHidden(id: string, isHidden: boolean): Promise<ProductReviewEntity> {
    return this.prisma.productReview.update({
      where: { id },
      data: { isHidden },
    });
  }

  async aggregateSummaries(componentIds?: string[]): Promise<Record<string, ComponentReviewSummary>> {
    const groups = await this.prisma.productReview.groupBy({
      by: ['componentId'],
      where: {
        isHidden: false,
        ...(componentIds && componentIds.length > 0 ? { componentId: { in: componentIds } } : {}),
      },
      _avg: { rating: true },
      _count: { id: true },
    });

    const out: Record<string, ComponentReviewSummary> = {};
    for (const g of groups) {
      out[g.componentId] = {
        componentId: g.componentId,
        averageRating: Math.round(((g._avg.rating ?? 0) + Number.EPSILON) * 10) / 10,
        reviewCount: g._count.id,
      };
    }
    return out;
  }
}
