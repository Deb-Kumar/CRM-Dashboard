import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type DepositStatus = 'REQUESTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
export type PaymentMethod =
  | 'BANK_TRANSFER'
  | 'UPI'
  | 'NEFT'
  | 'RTGS'
  | 'IMPS'
  | 'CHEQUE'
  | 'CASH'
  | 'CARD'
  | 'OTHER';

export interface DepositStatusHistoryItem {
  status: DepositStatus;
  changedBy: Types.ObjectId;
  changedAt: Date;
  note?: string;
}

export interface IDeposit extends Document {
  _id: Types.ObjectId;
  depositCode: string;
  clientId: Types.ObjectId;
  amountMinor: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  companyAccountId?: Types.ObjectId | null;
  status: DepositStatus;
  notes?: string;
  rejectionReason?: string;
  ledgerTransactionId?: Types.ObjectId;
  statusHistory: DepositStatusHistoryItem[];
  createdBy: Types.ObjectId;
  verifiedBy?: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const depositSchema = new Schema<IDeposit>(
  {
    depositCode: { type: String, required: true, unique: true, trim: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR', uppercase: true },
    paymentMethod: {
      type: String,
      required: true,
      enum: ['BANK_TRANSFER', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'CHEQUE', 'CASH', 'CARD', 'OTHER']
    },
    paymentReference: { type: String, required: true, trim: true, maxlength: 120 },
    companyAccountId: { type: Schema.Types.ObjectId, ref: 'CompanyAccount', default: null },
    status: {
      type: String,
      enum: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'],
      default: 'REQUESTED'
    },
    notes: { type: String, trim: true, maxlength: 500 },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    ledgerTransactionId: { type: Schema.Types.ObjectId, ref: 'LedgerTransaction' },
    statusHistory: {
      type: [
        {
          status: {
            type: String,
            enum: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'],
            required: true
          },
          changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          changedAt: { type: Date, default: Date.now },
          note: { type: String }
        }
      ],
      default: []
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date }
  },
  {
    timestamps: true,
    collection: 'deposits'
  }
);

depositSchema.index({ clientId: 1, status: 1 });
depositSchema.index({ status: 1, createdAt: -1 });
depositSchema.index({ companyAccountId: 1 });

export const DepositModel =
  (mongoose.models.Deposit as mongoose.Model<IDeposit>) ||
  mongoose.model<IDeposit>('Deposit', depositSchema);
