import { Prisma, PrismaClient } from '@prisma/client';
import { logger } from './logger.js';

export type AuditResult = 'SUCCESS' | 'DENIED' | 'FAILED';

export interface AuditRecordInput {
  actorId: string;
  actorRole: string;
  action: string;
  resource: string;
  result: AuditResult;
  context?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN = /password|token|secret|apikey|api_key|authorization|cookie|hash/i;

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      out[k] = sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function sanitizeAuditContext(context?: Record<string, unknown>): Record<string, unknown> {
  if (!context || typeof context !== 'object') return {};
  return sanitizeValue(context, 0) as Record<string, unknown>;
}

type PrismaWithOptionalAudit = PrismaClient & {
  auditLog?: {
    create?: (args: {
      data: {
        actorId: string;
        actorRole: string;
        action: string;
        resource: string;
        result: AuditResult;
        contextJson: Prisma.InputJsonValue;
      };
    }) => Promise<unknown>;
  };
};

export class AuditService {
  constructor(private readonly prisma: PrismaClient) {}

  async record(entry: AuditRecordInput): Promise<void> {
    const safeContext = sanitizeAuditContext(entry.context);
    const timestamp = new Date().toISOString();

    logger.info(
      {
        audit: true,
        actor: { id: entry.actorId, role: entry.actorRole },
        action: entry.action,
        resource: entry.resource,
        result: entry.result,
        timestamp,
        context: safeContext,
      },
      'Audit event',
    );

    const auditModel = (this.prisma as PrismaWithOptionalAudit).auditLog;
    if (!auditModel || typeof auditModel.create !== 'function') {
      return;
    }

    try {
      await auditModel.create({
        data: {
          actorId: entry.actorId,
          actorRole: entry.actorRole,
          action: entry.action,
          resource: entry.resource,
          result: entry.result,
          contextJson: safeContext as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      logger.warn(
        {
          action: entry.action,
          resource: entry.resource,
          error: err instanceof Error ? err.message : 'UNKNOWN_ERROR',
        },
        'Failed to persist audit log entry',
      );
    }
  }
}
