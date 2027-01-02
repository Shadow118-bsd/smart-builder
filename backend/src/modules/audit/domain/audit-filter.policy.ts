export interface AuditFilterCriteria {
  action?: string;
  actorRole?: string;
  result?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

export function normalizeAuditFilter(raw: {
  action?: string;
  actorRole?: string;
  result?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}): AuditFilterCriteria {
  const page = Math.max(1, Number.isFinite(raw.page) ? Math.floor(raw.page!) : 1);
  const limit = Math.max(1, Math.min(100, Number.isFinite(raw.limit) ? Math.floor(raw.limit!) : 30));

  const fromDate = raw.from ? new Date(raw.from) : undefined;
  const toDate = raw.to ? new Date(raw.to) : undefined;

  return {
    action: raw.action?.trim() || undefined,
    actorRole: raw.actorRole?.trim() || undefined,
    result: raw.result?.trim() || undefined,
    from: fromDate && Number.isFinite(fromDate.getTime()) ? fromDate : undefined,
    to: toDate && Number.isFinite(toDate.getTime()) ? toDate : undefined,
    page,
    limit,
  };
}
