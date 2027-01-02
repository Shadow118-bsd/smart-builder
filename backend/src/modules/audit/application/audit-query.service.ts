import { PrismaClient } from '@prisma/client';
import { normalizeAuditFilter } from '../domain/audit-filter.policy.js';
import {
  PrismaAuditQueryRepository,
  type AuditQueryRepositoryPort,
} from '../infrastructure/prisma-audit.repository.js';

export class AuditQueryService {
  private readonly repo: AuditQueryRepositoryPort;

  constructor(prisma: PrismaClient, repo?: AuditQueryRepositoryPort) {
    this.repo = repo ?? new PrismaAuditQueryRepository(prisma);
  }

  async listLogs(query: {
    action?: string;
    actorRole?: string;
    result?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const filter = normalizeAuditFilter(query);
    const { items, total } = await this.repo.findMany(filter);
    return {
      items,
      total,
      page: filter.page,
      limit: filter.limit,
      totalPages: Math.max(1, Math.ceil(total / filter.limit)),
    };
  }
}
