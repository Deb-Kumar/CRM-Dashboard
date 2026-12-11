import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ILedgerEntry extends Document {
  _id: Types.ObjectId;
  entryNumber: string;
  transactionId: Types.ObjectId;
  coaAccountId: Types.ObjectId;
  coaCode: string;
  companyAccountId?: Types.ObjectId | null;
  clientId?: Types.ObjectId | null;
  debitMinor: number;
  creditMinor: number;
  currency: string;
  transactionDate: Date;
  referenceType: string;
  referenceId: string;
  description: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const ledgerEntrySchema = new Schema<ILedgerEntry>(
  {
    entryNumber: { type: String, required: true, unique: true, trim: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'LedgerTransaction', required: true },
    coaAccountId: { type: Schema.Types.ObjectId, ref: 'ChartOfAccount', required: true },
    coaCode: { type: String, required: true, trim: true },
    companyAccountId: { type: Schema.Types.ObjectId, ref: 'CompanyAccount', default: null },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    debitMinor: { type: Number, required: true, min: 0 },
    creditMinor: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', uppercase: true },
    transactionDate: { type: Date, required: true, default: Date.now },
    referenceType: { type: String, required: true, trim: true },
    referenceId: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'ledger_entries'
  }
);

ledgerEntrySchema.index({ transactionId: 1 });
ledgerEntrySchema.index({ coaAccountId: 1, transactionDate: -1 });
ledgerEntrySchema.index({ coaCode: 1, clientId: 1 });
ledgerEntrySchema.index({ companyAccountId: 1, transactionDate: -1 });
ledgerEntrySchema.index({ clientId: 1, transactionDate: -1 });
ledgerEntrySchema.index({ referenceType: 1, referenceId: 1 });

export const LedgerEntryModel =
  (mongoose.models.LedgerEntry as mongoose.Model<ILedgerEntry>) ||
  mongoose.model<ILedgerEntry>('LedgerEntry', ledgerEntrySchema);
