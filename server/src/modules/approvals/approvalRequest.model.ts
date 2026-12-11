import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type ApprovalRequestType =
  | 'BALANCE_ADJUSTMENT'
  | 'CREDIT_LIMIT_CHANGE'
  | 'ACCOUNT_TRANSFER'
  | 'EXPENSE'
  | 'BOOKING';

export interface IApprovalRequest extends Document {
  _id: Types.ObjectId;
  requestCode: string;
  requestType: ApprovalRequestType;
  entityType: string;
  entityId: string;
  clientId?: Types.ObjectId | null;
  amountMinor?: number;
  payload: Record<string, unknown>;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  makerId: Types.ObjectId;
  checkerId?: Types.ObjectId;
  decisionNote?: string;
  decidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const approvalRequestSchema = new Schema<IApprovalRequest>(
  {
    requestCode: { type: String, required: true, unique: true, trim: true },
    requestType: {
      type: String,
      required: true,
      enum: [
        'BALANCE_ADJUSTMENT',
        'CREDIT_LIMIT_CHANGE',
        'ACCOUNT_TRANSFER',
        'EXPENSE',
        'BOOKING'
      ]
    },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, required: true, trim: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    amountMinor: { type: Number },
    payload: { type: Schema.Types.Mixed, default: {} },
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'],
      default: 'PENDING'
    },
    makerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    checkerId: { type: Schema.Types.ObjectId, ref: 'User' },
    decisionNote: { type: String, trim: true },
    decidedAt: { type: Date }
  },
  {
    timestamps: true,
    collection: 'approval_requests'
  }
);

approvalRequestSchema.index({ status: 1, requestType: 1, createdAt: -1 });
approvalRequestSchema.index({ entityType: 1, entityId: 1 });
approvalRequestSchema.index({ makerId: 1 });

export const ApprovalRequestModel =
  (mongoose.models.ApprovalRequest as mongoose.Model<IApprovalRequest>) ||
  mongoose.model<IApprovalRequest>('ApprovalRequest', approvalRequestSchema);
