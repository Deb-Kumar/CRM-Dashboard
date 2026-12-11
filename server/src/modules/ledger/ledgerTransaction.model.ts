import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type LedgerTransactionType =
  | 'OPENING_BALANCE'
  | 'DEPOSIT'
  | 'BOOKING_CHARGE'
  | 'SUPPLIER_PAYMENT'
  | 'CLIENT_REPAYMENT'
  | 'ACCOUNT_TRANSFER'
  | 'ADJUSTMENT'
  | 'REVERSAL';

export interface ILedgerTransaction extends Document {
  _id: Types.ObjectId;
  transactionNumber: string;
  idempotencyKey: string;
  transactionDate: Date;
  transactionType: LedgerTransactionType;
  referenceType: string;
  referenceId: string;
  description: string;
  currency: string;
  totalDebitMinor: number;
  totalCreditMinor: number;
  status: 'POSTED' | 'REVERSED';
  reversedByTransactionId?: Types.ObjectId;
  reversesTransactionId?: Types.ObjectId;
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  sheetSyncedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ledgerTransactionSchema = new Schema<ILedgerTransaction>(
  {
    transactionNumber: { type: String, required: true, unique: true, trim: true },
    idempotencyKey: { type: String, required: true, unique: true, trim: true },
    transactionDate: { type: Date, required: true, default: Date.now },
    transactionType: {
      type: String,
      required: true,
      enum: [
        'OPENING_BALANCE',
        'DEPOSIT',
        'BOOKING_CHARGE',
        'SUPPLIER_PAYMENT',
        'CLIENT_REPAYMENT',
        'ACCOUNT_TRANSFER',
        'ADJUSTMENT',
        'REVERSAL'
      ]
    },
    referenceType: { type: String, required: true, trim: true },
    referenceId: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    currency: { type: String, default: 'INR', uppercase: true },
    totalDebitMinor: { type: Number, required: true, min: 1 },
    totalCreditMinor: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['POSTED', 'REVERSED'],
      default: 'POSTED'
    },
    reversedByTransactionId: { type: Schema.Types.ObjectId, ref: 'LedgerTransaction' },
    reversesTransactionId: { type: Schema.Types.ObjectId, ref: 'LedgerTransaction' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    sheetSyncedAt: { type: Date, default: null }
  },
  {
    timestamps: true,
    collection: 'ledger_transactions'
  }
);

ledgerTransactionSchema.index({ transactionDate: -1 });
ledgerTransactionSchema.index({ referenceType: 1, referenceId: 1 });
ledgerTransactionSchema.index({ transactionType: 1, status: 1 });

export const LedgerTransactionModel =
  (mongoose.models.LedgerTransaction as mongoose.Model<ILedgerTransaction>) ||
  mongoose.model<ILedgerTransaction>('LedgerTransaction', ledgerTransactionSchema);
