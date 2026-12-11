import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type ReconciliationMatchStatus =
  | 'MATCHED'
  | 'UNMATCHED_BANK'
  | 'UNMATCHED_LEDGER'
  | 'DIFFERENCE';

export interface ReconciliationItem {
  statementDate?: Date;
  statementRef?: string;
  description: string;
  statementAmountMinor: number;
  ledgerAmountMinor?: number;
  direction: 'CREDIT' | 'DEBIT';
  matchStatus: ReconciliationMatchStatus;
  matchedLedgerEntryId?: Types.ObjectId;
  notes?: string;
}

export interface IReconciliationRecord extends Document {
  _id: Types.ObjectId;
  reconciliationCode: string;
  companyAccountId: Types.ObjectId;
  periodStart: Date;
  periodEnd: Date;
  statementOpeningMinor: number;
  statementClosingMinor: number;
  systemClosingMinor: number;
  differenceMinor: number;
  status: 'IN_PROGRESS' | 'RECONCILED' | 'DISCREPANCY';
  summary: {
    matchedCount: number;
    unmatchedBankCount: number;
    unmatchedLedgerCount: number;
    differenceCount: number;
  };
  items: ReconciliationItem[];
  createdBy: Types.ObjectId;
  completedBy?: Types.ObjectId;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const reconciliationSchema = new Schema<IReconciliationRecord>(
  {
    reconciliationCode: { type: String, required: true, unique: true, trim: true },
    companyAccountId: { type: Schema.Types.ObjectId, ref: 'CompanyAccount', required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    statementOpeningMinor: { type: Number, required: true },
    statementClosingMinor: { type: Number, required: true },
    systemClosingMinor: { type: Number, required: true },
    differenceMinor: { type: Number, required: true },
    status: {
      type: String,
      enum: ['IN_PROGRESS', 'RECONCILED', 'DISCREPANCY'],
      default: 'IN_PROGRESS'
    },
    summary: {
      matchedCount: { type: Number, default: 0 },
      unmatchedBankCount: { type: Number, default: 0 },
      unmatchedLedgerCount: { type: Number, default: 0 },
      differenceCount: { type: Number, default: 0 }
    },
    items: [
      {
        statementDate: { type: Date },
        statementRef: { type: String },
        description: { type: String, required: true },
        statementAmountMinor: { type: Number, required: true },
        ledgerAmountMinor: { type: Number },
        direction: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
        matchStatus: {
          type: String,
          enum: ['MATCHED', 'UNMATCHED_BANK', 'UNMATCHED_LEDGER', 'DIFFERENCE'],
          required: true
        },
        matchedLedgerEntryId: { type: Schema.Types.ObjectId, ref: 'LedgerEntry' },
        notes: { type: String }
      }
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    completedAt: { type: Date }
  },
  {
    timestamps: true,
    collection: 'reconciliation_records'
  }
);

reconciliationSchema.index({ companyAccountId: 1, periodEnd: -1 });
reconciliationSchema.index({ status: 1 });

export const ReconciliationRecordModel =
  (mongoose.models.ReconciliationRecord as mongoose.Model<IReconciliationRecord>) ||
  mongoose.model<IReconciliationRecord>('ReconciliationRecord', reconciliationSchema);
