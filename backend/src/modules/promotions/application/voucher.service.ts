import { Prisma, PrismaClient } from '@prisma/client';
import {
  ConflictAppError,
  NotFoundAppError,
} from '../../../shared/errors/app-error.js';
import type { AuthActor } from '../../../shared/http/auth.middleware.js';
import { AuditService } from '../../../shared/infrastructure/audit.service.js';
import type { VoucherCalculationResult, VoucherPort } from '../contracts/index.js';
import {
  assertValidVoucherConfig,
  evaluateVoucherEligibility,
  normalizeVoucherCode,
} from '../domain/voucher-policy.js';
import {
  PrismaVoucherRepository,
  type VoucherRepositoryPort,
} from '../infrastructure/prisma-voucher.repository.js';

export interface CreateVoucherInput {
  code: string;
  description: string;
  discountType: 'PERCENT' | 'FIXED_AMOUNT';
  discountValue: number;
  minOrderVnd?: number;
  maxDiscountVnd?: number | null;
  usageLimit?: number;
  perUserLimit?: number;
  startsAt?: string;
  expiresAt?: string | null;
  isActive?: boolean;
}

export type UpdateVoucherInput = Partial<Omit<CreateVoucherInput, 'code'>>;

export class VoucherService implements VoucherPort {
  private readonly repo: VoucherRepositoryPort;
  private readonly audit: AuditService;

  constructor(
    private readonly prisma: PrismaClient,
    deps: { repo?: VoucherRepositoryPort; audit?: AuditService } = {},
  ) {
    this.repo = deps.repo ?? new PrismaVoucherRepository(prisma);
    this.audit = deps.audit ?? new AuditService(prisma);
  }

  async listPublicVouchers() {
    return this.repo.listPublicActive(new Date());
  }

  async listAdminVouchers() {
    return this.repo.listAllAdmin();
  }

  async validateForOrder(
    rawCode: string,
    subtotalVnd: number,
    userId: string,
  ): Promise<VoucherCalculationResult> {
    const code = normalizeVoucherCode(rawCode);
    const voucher = await this.repo.findByCode(code);
    if (!voucher) {
      throw new NotFoundAppError('VOUCHER_NOT_FOUND', `Không tìm thấy mã giảm giá "${code}"`);
    }
    const userUsedCount = await this.repo.countUserRedemptions(voucher.id, userId);
    const { discountVnd } = evaluateVoucherEligibility(voucher, {
      subtotalVnd,
      userUsedCount,
    });

    return {
      voucherId: voucher.id,
      code: voucher.code,
      description: voucher.description,
      discountType: voucher.discountType,
      discountValue: voucher.discountValue,
      discountVnd,
    };
  }

  async reserveVoucherAtomic(
    tx: unknown,
    params: { code: string; subtotalVnd: number; userId: string; orderId: string },
  ): Promise<VoucherCalculationResult> {
    const client = tx as Prisma.TransactionClient;
    const code = normalizeVoucherCode(params.code);
    const voucher = await client.voucher.findUnique({ where: { code } });
    if (!voucher) {
      throw new NotFoundAppError('VOUCHER_NOT_FOUND', `Không tìm thấy mã giảm giá "${code}"`);
    }

    const userUsedCount = await client.voucherRedemption.count({
      where: { voucherId: voucher.id, userId: params.userId },
    });

    const { discountVnd } = evaluateVoucherEligibility(voucher, {
      subtotalVnd: params.subtotalVnd,
      userUsedCount,
    });

    // Atomic conditional increment prevents overselling last voucher slot under concurrent checkouts
    const claimed = await client.voucher.updateMany({
      where: {
        id: voucher.id,
        isActive: true,
        usedCount: { lt: voucher.usageLimit },
      },
      data: {
        usedCount: { increment: 1 },
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictAppError('VOUCHER_EXHAUSTED', `Mã giảm giá "${voucher.code}" vừa hết lượt sử dụng`);
    }

    await client.voucherRedemption.create({
      data: {
        voucherId: voucher.id,
        userId: params.userId,
        orderId: params.orderId,
        discountVnd,
      },
    });

    return {
      voucherId: voucher.id,
      code: voucher.code,
      description: voucher.description,
      discountType: voucher.discountType,
      discountValue: voucher.discountValue,
      discountVnd,
    };
  }

  async releaseVoucher(tx: unknown, orderId: string): Promise<void> {
    const client = tx as Prisma.TransactionClient;
    if (!client.voucherRedemption || typeof client.voucherRedemption.findMany !== 'function') {
      return;
    }
    const redemptions = await client.voucherRedemption.findMany({
      where: { orderId },
    });
    for (const r of redemptions) {
      const deleted = await client.voucherRedemption.deleteMany({
        where: { id: r.id },
      });
      if (deleted.count === 1) {
        await client.voucher.updateMany({
          where: { id: r.voucherId, usedCount: { gt: 0 } },
          data: { usedCount: { decrement: 1 } },
        });
      }
    }
  }

  async createVoucherAdmin(actor: AuthActor, input: CreateVoucherInput) {
    const code = normalizeVoucherCode(input.code);
    const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

    assertValidVoucherConfig({
      code,
      discountType: input.discountType,
      discountValue: input.discountValue,
      minOrderVnd: input.minOrderVnd ?? 0,
      maxDiscountVnd: input.maxDiscountVnd ?? null,
      usageLimit: input.usageLimit ?? 100,
      perUserLimit: input.perUserLimit ?? 1,
      startsAt,
      expiresAt,
    });

    try {
      const created = await this.repo.create({
        code,
        description: input.description.trim(),
        discountType: input.discountType,
        discountValue: input.discountValue,
        minOrderVnd: input.minOrderVnd ?? 0,
        maxDiscountVnd: input.maxDiscountVnd ?? null,
        usageLimit: input.usageLimit ?? 100,
        perUserLimit: input.perUserLimit ?? 1,
        startsAt,
        expiresAt,
        isActive: input.isActive ?? true,
      });

      await this.audit.record({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ADMIN_VOUCHER_CREATE',
        resource: `voucher:${created.id}`,
        result: 'SUCCESS',
        context: { code: created.code, discountType: created.discountType, discountValue: created.discountValue },
      });

      return created;
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'P2002') {
        throw new ConflictAppError('VOUCHER_ALREADY_EXISTS', `Mã giảm giá "${code}" đã tồn tại`);
      }
      throw err;
    }
  }

  async updateVoucherAdmin(actor: AuthActor, id: string, input: UpdateVoucherInput) {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundAppError('VOUCHER_NOT_FOUND', 'Không tìm thấy mã giảm giá');
    }

    const nextStartsAt = input.startsAt !== undefined ? new Date(input.startsAt) : existing.startsAt;
    const nextExpiresAt =
      input.expiresAt !== undefined
        ? input.expiresAt === null
          ? null
          : new Date(input.expiresAt)
        : existing.expiresAt;

    assertValidVoucherConfig({
      code: existing.code,
      discountType: input.discountType ?? existing.discountType,
      discountValue: input.discountValue ?? existing.discountValue,
      minOrderVnd: input.minOrderVnd ?? existing.minOrderVnd,
      maxDiscountVnd: input.maxDiscountVnd !== undefined ? input.maxDiscountVnd : existing.maxDiscountVnd,
      usageLimit: input.usageLimit ?? existing.usageLimit,
      perUserLimit: input.perUserLimit ?? existing.perUserLimit,
      startsAt: nextStartsAt,
      expiresAt: nextExpiresAt,
    });

    const updated = await this.repo.update(id, {
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
      ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
      ...(input.minOrderVnd !== undefined ? { minOrderVnd: input.minOrderVnd } : {}),
      ...(input.maxDiscountVnd !== undefined ? { maxDiscountVnd: input.maxDiscountVnd } : {}),
      ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
      ...(input.perUserLimit !== undefined ? { perUserLimit: input.perUserLimit } : {}),
      ...(input.startsAt !== undefined ? { startsAt: nextStartsAt } : {}),
      ...(input.expiresAt !== undefined ? { expiresAt: nextExpiresAt } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });

    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_VOUCHER_UPDATE',
      resource: `voucher:${updated.id}`,
      result: 'SUCCESS',
      context: { code: updated.code, isActive: updated.isActive },
    });

    return updated;
  }

  async deleteVoucherAdmin(actor: AuthActor, id: string) {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw new NotFoundAppError('VOUCHER_NOT_FOUND', 'Không tìm thấy mã giảm giá');
    }

    await this.repo.delete(id);
    await this.audit.record({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_VOUCHER_DELETE',
      resource: `voucher:${id}`,
      result: 'SUCCESS',
      context: { code: existing.code },
    });
    return { deleted: true, id };
  }
}
