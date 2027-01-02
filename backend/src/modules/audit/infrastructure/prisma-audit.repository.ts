import { Prisma, PrismaClient } from '@prisma/client';
import type { AuditLogView } from '../contracts/index.js';
import type { AuditFilterCriteria } from '../domain/audit-filter.policy.js';

export interface AuditQueryRepositoryPort {
  findMany(filter: AuditFilterCriteria): Promise<{ items: AuditLogView[]; total: number }>;
}

export class PrismaAuditQueryRepository implements AuditQueryRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findMany(filter: AuditFilterCriteria): Promise<{ items: AuditLogView[]; total: number }> {
    const where: Prisma.AuditLogWhereInput = {};
    if (filter.action) {
      where.action = { contains: filter.action, mode: 'insensitive' };
    }
    if (filter.actorRole) {
      where.actorRole = filter.actorRole;
    }
    if (filter.result) {
      where.result = filter.result;
    }
    if (filter.from || filter.to) {
      where.createdAt = {
        ...(filter.from ? { gte: filter.from } : {}),
        ...(filter.to ? { lte: filter.to } : {}),
      };
    }

    const skip = (filter.page - 1) * filter.limit;
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: filter.limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return { items, total };
  }
}
