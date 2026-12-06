import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { AuditableType } from './auditableTypes.js';
import { redactAuditMetadata } from './auditRedaction.js';
import { ActorType, AuditLog } from './entities/AuditLog.entity.js';

export type AuditAction =
  | 'application.created'
  | 'application.updated'
  | 'application.deleted'
  | 'application.submitted'
  | 'application.reviewer_assigned'
  | 'application.decided'
  | 'risk_check.completed'
  | 'risk_check.failed';

export interface AuditEntry {
  action: AuditAction;
  auditable: [AuditableType, string];
  // null when the worker acted
  actorId: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditLogsService {
  // takes the caller's manager, so the row commits or rolls back with the change it records
  async record(
    manager: EntityManager,
    {
      action,
      auditable: [auditableType, auditableId],
      actorId,
      metadata = {},
    }: AuditEntry,
  ) {
    const row = manager.create(AuditLog, {
      action,
      auditableType,
      auditableId,
      actorId,
      actorType: actorId ? ActorType.User : ActorType.System,
      metadata: redactAuditMetadata(metadata),
    });
    await manager.save(row);
  }
}
