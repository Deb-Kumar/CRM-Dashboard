import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ISystemSetting extends Document {
  _id: Types.ObjectId;
  key: 'GLOBAL';
  companyProfile: {
    name: string;
    email: string;
    phone: string;
    address: string;
    taxId: string;
    defaultCurrency: string;
  };
  approvalThresholds: {
    highValueBookingMinor: number;
    highValueExpenseMinor: number;
    largeTransferMinor: number;
    requireMakerChecker: boolean;
  };
  creditPolicies: {
    defaultCreditLimitMinor: number;
    defaultMinBalanceMinor: number;
    blockOverdueClients: boolean;
    allowCreditBookingByDefault: boolean;
  };
  googleSheets?: {
    enabled: boolean;
    spreadsheetId: string;
    webhookUrl?: string;
    tabName: string;
    lastSyncedAt?: Date | null;
    lastSyncError?: string | null;
  };
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const systemSettingSchema = new Schema<ISystemSetting>(
  {
    key: { type: String, enum: ['GLOBAL'], default: 'GLOBAL', unique: true },
    companyProfile: {
      name: { type: String, default: 'NEED82 Travel & Corporate Services Pvt. Ltd.' },
      email: { type: String, default: 'finance@need82.local' },
      phone: { type: String, default: '+91-22-4000-1000' },
      address: { type: String, default: 'Mumbai, Maharashtra, India' },
      taxId: { type: String, default: '27AAACF0000A1Z5' },
      defaultCurrency: { type: String, default: 'INR' }
    },
    approvalThresholds: {
      highValueBookingMinor: { type: Number, default: 10000000 }, // ₹1,00,000
      highValueExpenseMinor: { type: Number, default: 2500000 },   // ₹25,000
      largeTransferMinor: { type: Number, default: 50000000 },     // ₹5,00,000
      requireMakerChecker: { type: Boolean, default: true }
    },
    creditPolicies: {
      defaultCreditLimitMinor: { type: Number, default: 5000000 }, // ₹50,000
      defaultMinBalanceMinor: { type: Number, default: 0 },
      blockOverdueClients: { type: Boolean, default: true },
      allowCreditBookingByDefault: { type: Boolean, default: true }
    },
    googleSheets: {
      enabled: { type: Boolean, default: true },
      spreadsheetId: { type: String, default: '' },
      webhookUrl: { type: String, default: '' },
      tabName: { type: String, default: 'All Transactions' },
      lastSyncedAt: { type: Date, default: null },
      lastSyncError: { type: String, default: null }
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'system_settings'
  }
);

export const SystemSettingModel =
  (mongoose.models.SystemSetting as mongoose.Model<ISystemSetting>) ||
  mongoose.model<ISystemSetting>('SystemSetting', systemSettingSchema);
