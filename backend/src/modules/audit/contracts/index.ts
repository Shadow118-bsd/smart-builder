export interface AuditLogView {
  id: string;
  actorId: string;
  actorRole: string;
  action: string;
  resource: string;
  result: string;
  contextJson: unknown;
  createdAt: Date;
}
