import { Prisma, PrismaClient } from '@prisma/client';
import type { VoucherDomainEntity } from '../domain/voucher-policy.js';

export interface VoucherRepositoryPort {
  findByCode(code: string): Promise<VoucherDomainEntity | null>;
  findById(id: string): Promise<VoucherDomainEntity | null>;
  listPublicActive(now: Date): Promise<VoucherDomainEntity[]>;
  listAllAdmin(): Promise<VoucherDomainEntity[]>;
  countUserRedemptions(voucherId: string, userId: string): Promise<number>;
  create(data: Prisma.VoucherCreateInput): Promise<VoucherDomainEntity>;
  update(id: string, data: Prisma.VoucherUpdateInput): Promise<VoucherDomainEntity>;
  delete(id: string): Promise<void>;
}

export class PrismaVoucherRepository implements VoucherRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findByCode(code: string): Promise<VoucherDomainEntity | null> {
    return this.prisma.voucher.findUnique({ where: { code } });
  }

  async findById(id: string): Promise<VoucherDomainEntity | null> {
    return this.prisma.voucher.findUnique({ where: { id } });
  }

  async listPublicActive(now: Date): Promise<VoucherDomainEntity[]> {
    const rows = await this.prisma.voucher.findMany({
      where: {
        isActive: true,
        startsAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ minOrderVnd: 'asc' }, { discountValue: 'desc' }],
    });
    return rows.filter((v) => v.usedCount < v.usageLimit);
  }

  async listAllAdmin(): Promise<VoucherDomainEntity[]> {
    return this.prisma.voucher.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async countUserRedemptions(voucherId: string, userId: string): Promise<number> {
    return this.prisma.voucherRedemption.count({
      where: { voucherId, userId },
    });
  }

  async create(data: Prisma.VoucherCreateInput): Promise<VoucherDomainEntity> {
    return this.prisma.voucher.create({ data });
  }

  async update(id: string, data: Prisma.VoucherUpdateInput): Promise<VoucherDomainEntity> {
    return this.prisma.voucher.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.voucher.delete({ where: { id } });
  }
}
