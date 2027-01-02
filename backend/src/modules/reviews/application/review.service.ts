import { PrismaClient } from '@prisma/client';
import {
  ConflictAppError,
  ForbiddenAppError,
  NotFoundAppError,
} from '../../../shared/errors/app-error.js';
import type { AuthActor } from '../../../shared/http/auth.middleware.js';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
import type { OrderVerificationPort } from '../../commerce/contracts/index.js';
import type { ComponentReviewSummary, ReviewSummaryPort } from '../contracts/index.js';
import { assertValidReviewInput } from '../domain/review-policy.js';
import {
  PrismaReviewRepository,
  type ReviewRepositoryPort,
} from '../infrastructure/prisma-review.repository.js';

export class ReviewService implements ReviewSummaryPort {
  private readonly repo: ReviewRepositoryPort;
  private readonly audit: AuditService;

  constructor(
    prisma: PrismaClient,
    private readonly orderVerification: OrderVerificationPort,
    deps: { repo?: ReviewRepositoryPort; audit?: AuditService } = {},
  ) {
    this.repo = deps.repo ?? new PrismaReviewRepository(prisma);
    this.audit = deps.audit ?? new AuditService(prisma);
  }

  async getSummaries(componentIds?: string[]): Promise<Record<string, ComponentReviewSummary>> {
    return this.repo.aggregateSummaries(componentIds);
  }

  async listForComponent(componentId: string, actor?: AuthActor) {
    const includeHidden = actor?.role === 'ADMIN';
    const items = await this.repo.listByComponent(componentId, includeHidden);
    const visible = items.filter((i) => !i.isHidden);
    const averageRating =
      visible.length > 0
        ? Math.round((visible.reduce((s, r) => s + r.rating, 0) / visible.length) * 10) / 10
        : 0;

    let canReview = false;
    let eligibleOrderId: string | null = null;
    if (actor?.id) {
      const match = await this.orderVerification.findDeliveredPurchase(actor.id, componentId);
      if (match) {
        const alreadyReviewed = items.some((r) => r.userId === actor.id && r.orderId === match.orderId);
        if (!alreadyReviewed) {
          canReview = true;
          eligibleOrderId = match.orderId;
        }
      }
    }

    return {
      componentId,
      averageRating,
      reviewCount: visible.length,
      canReview,
      eligibleOrderId,
      items,
    };
  }

  async createReview(
    actor: AuthActor,
    input: { componentId: string; orderId?: string; rating: number; comment: string },
  ) {
    const { rating, comment } = assertValidReviewInput({
      rating: input.rating,
      comment: input.comment,
    });

    const verifiedPurchase = await this.orderVerification.findDeliveredPurchase(
      actor.id,
      input.componentId,
      input.orderId,
    );
    if (!verifiedPurchase) {
      throw new ForbiddenAppError(
        'VERIFIED_PURCHASE_REQUIRED',
        'Chỉ khách hàng đã mua và nhận thành công sản phẩm này mới có thể gửi đánh giá',
      );
    }

    try {
      const created = await this.repo.create({
        componentId: input.componentId,
        userId: actor.id,
        orderId: verifiedPurchase.orderId,
        authorName: actor.fullName || actor.email.split('@')[0] || 'Khách hàng',
        rating,
        comment,
      });

      await this.audit.record({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'REVIEW_CREATE',
        resource: `review:${created.id}`,
        result: 'SUCCESS',
        context: {
          componentId: input.componentId,
          orderId: verifiedPurchase.orderId,
          rating,
        },
      });
      return created;
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'P2002') {
        throw new ConflictAppError(
          'REVIEW_ALREADY_EXISTS',
          'Bạn đã gửi đánh giá cho sản phẩm này trong đơn hàng tương ứng rồi',
        );
      }
      throw err;
    }
  }

  async listAdminReviews(limit = 50) {
    return this.repo.listAllAdmin(Math.max(1, Math.min(200, limit)));
  }

  async setVisibilityAdmin(actor: AuthActor, reviewId: string, isHidden: boolean) {
    const existing = await this.repo.findById(reviewId);
    if (!existing) {
      throw new NotFoundAppError('REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá');
    }
    const updated = await this.repo.setHidden(reviewId, isHidden);
    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: isHidden ? 'ADMIN_REVIEW_HIDE' : 'ADMIN_REVIEW_SHOW',
      resource: `review:${reviewId}`,
      result: 'SUCCESS',
      context: { componentId: existing.componentId },
    });
    return updated;
  }
}
