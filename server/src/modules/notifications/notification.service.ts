import type { ClientSession } from 'mongoose';
import { NotificationModel, type NotificationType } from './notification.model.js';

export interface CreateNotificationInput {
  recipientUserId?: string;
  recipientRole?: 'ADMIN' | 'ACCOUNTS' | 'CLIENT';
  clientId?: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  session?: ClientSession;
}

export const notificationService = {
  async notify(input: CreateNotificationInput) {
    const [doc] = await NotificationModel.create(
      [
        {
          recipientUserId: input.recipientUserId ?? null,
          recipientRole: input.recipientRole ?? null,
          clientId: input.clientId ?? null,
          type: input.type,
          title: input.title,
          message: input.message,
          entityType: input.entityType,
          entityId: input.entityId
        }
      ],
      input.session ? { session: input.session } : undefined
    );
    return doc;
  }
};
