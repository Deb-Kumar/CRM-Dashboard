import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type CoaCategory = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type NormalBalance = 'DEBIT' | 'CREDIT';

export interface IChartOfAccount extends Document {
  _id: Types.ObjectId;
  code: string;
  name: string;
  category: CoaCategory;
  normalBalance: NormalBalance;
  isSystem: boolean;
  isActive: boolean;
  description?: string;
  createdAt: Date;
  updatedAt: Date;
}

const chartOfAccountSchema = new Schema<IChartOfAccount>(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']
    },
    normalBalance: {
      type: String,
      required: true,
      enum: ['DEBIT', 'CREDIT']
    },
    isSystem: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
    description: { type: String, trim: true }
  },
  {
    timestamps: true,
    collection: 'chart_of_accounts'
  }
);

chartOfAccountSchema.index({ category: 1, isActive: 1 });

export const ChartOfAccountModel =
  (mongoose.models.ChartOfAccount as mongoose.Model<IChartOfAccount>) ||
  mongoose.model<IChartOfAccount>('ChartOfAccount', chartOfAccountSchema);

export const COA_CODES = {
  COMPANY_BANK: '1010',
  COMPANY_CASH: '1020',
  COMPANY_OTHER: '1030',
  CLIENT_RECEIVABLES: '1200',
  CLIENT_PREPAID_LIABILITY: '2100',
  SUPPLIER_PAYABLES: '2200',
  OPENING_BALANCE_EQUITY: '3000',
  BOOKING_REVENUE: '4100',
  BOOKING_COST_OF_SALES: '5100',
  EXPENSE_OFFICE: '5210',
  EXPENSE_EMPLOYEE: '5220',
  EXPENSE_TRAVEL: '5230',
  EXPENSE_BANK_CHARGES: '5240',
  EXPENSE_OPERATIONAL: '5250',
  EXPENSE_OTHER: '5260',
  EXCEPTIONAL_ADJUSTMENT: '5900'
} as const;
