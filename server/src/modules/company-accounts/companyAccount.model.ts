import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type CompanyAccountType = 'BANK' | 'CASH' | 'OTHER';

export interface ICompanyAccount extends Document {
  _id: Types.ObjectId;
  accountCode: string;
  accountName: string;
  accountType: CompanyAccountType;
  bankName?: string;
  accountNumber?: string;
  currency: string;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  coaAccountId: Types.ObjectId;
  status: 'ACTIVE' | 'INACTIVE';
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const companyAccountSchema = new Schema<ICompanyAccount>(
  {
    accountCode: { type: String, required: true, unique: true, trim: true },
    accountName: { type: String, required: true, trim: true, maxlength: 120 },
    accountType: {
      type: String,
      required: true,
      enum: ['BANK', 'CASH', 'OTHER']
    },
    bankName: { type: String, trim: true },
    accountNumber: { type: String, trim: true },
    currency: { type: String, default: 'INR', uppercase: true },
    openingBalanceMinor: { type: Number, required: true, default: 0, min: 0 },
    currentBalanceMinor: { type: Number, required: true, default: 0 },
    coaAccountId: { type: Schema.Types.ObjectId, ref: 'ChartOfAccount', required: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE'
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'company_accounts'
  }
);

companyAccountSchema.index({ accountType: 1, status: 1 });

export const CompanyAccountModel =
  (mongoose.models.CompanyAccount as mongoose.Model<ICompanyAccount>) ||
  mongoose.model<ICompanyAccount>('CompanyAccount', companyAccountSchema);
