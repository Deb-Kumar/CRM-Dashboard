import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type NotificationType =
  | 'DEPOSIT_SUBMITTED'
  | 'DEPOSIT_APPROVED'
  | 'DEPOSIT_REJECTED'
  | 'BOOKING_SUBMITTED'
  | 'BOOKING_APPROVED'
  | 'BOOKING_REJECTED'
  | 'BOOKING_CONFIRMED'
  | 'PAYMENT_COMPLETED'
  | 'CREDIT_LIMIT_REACHED'
  | 'OUTSTANDING_REMINDER'
  | 'APPROVAL_REQUIRED';

export interface INotification extends Document {
  _id: Types.ObjectId;
  recipientUserId?: Types.ObjectId | null;
  recipientRole?: 'ADMIN' | 'ACCOUNTS' | 'CLIENT' | null;
  clientId?: Types.ObjectId | null;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  readAt?: Date;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipientUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    recipientRole: { type: String, enum: ['ADMIN', 'ACCOUNTS', 'CLIENT', null], default: null },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    type: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    entityType: { type: String },
    entityId: { type: String },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'notifications'
  }
);

notificationSchema.index({ recipientUserId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientRole: 1, createdAt: -1 });
notificationSchema.index({ clientId: 1, createdAt: -1 });

export const NotificationModel =
  (mongoose.models.Notification as mongoose.Model<INotification>) ||
  mongoose.model<INotification>('Notification', notificationSchema);
