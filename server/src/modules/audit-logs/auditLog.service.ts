import type { ClientSession } from 'mongoose';
import { AuditLogModel } from './auditLog.model.js';

export interface CreateAuditLogInput {
  userId?: string;
  userRole: string;
  action: string;
  module: string;
  entityType: string;
  entityId: string;
  previousState?: unknown;
  newState?: unknown;
  reason?: string;
  metadata?: {
    ip?: string;
    userAgent?: string;
    requestId?: string;
  };
  session?: ClientSession;
}

export const auditLogService = {
  async record(input: CreateAuditLogInput) {
    const [doc] = await AuditLogModel.create(
      [
        {
          userId: input.userId || undefined,
          userRole: input.userRole,
          action: input.action,
          module: input.module,
          entityType: input.entityType,
          entityId: input.entityId,
          previousState: input.previousState,
          newState: input.newState,
          reason: input.reason,
          metadata: input.metadata
        }
      ],
      input.session ? { session: input.session } : undefined
    );
    return doc;
  }
};
