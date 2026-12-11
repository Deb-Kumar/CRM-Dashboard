import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IClientWallet extends Document {
  _id: Types.ObjectId;
  clientId: Types.ObjectId;
  currency: string;
  prepaidBalanceMinor: number;
  outstandingReceivableMinor: number;
  reservedAmountMinor: number;
  totalDepositsMinor: number;
  totalPrepaidUsedMinor: number;
  totalCreditUsedMinor: number;
  lastTransactionAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const clientWalletSchema = new Schema<IClientWallet>(
  {
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true, unique: true },
    currency: { type: String, default: 'INR', uppercase: true },
    prepaidBalanceMinor: { type: Number, default: 0 },
    outstandingReceivableMinor: { type: Number, default: 0 },
    reservedAmountMinor: { type: Number, default: 0, min: 0 },
    totalDepositsMinor: { type: Number, default: 0, min: 0 },
    totalPrepaidUsedMinor: { type: Number, default: 0, min: 0 },
    totalCreditUsedMinor: { type: Number, default: 0, min: 0 },
    lastTransactionAt: { type: Date }
  },
  {
    timestamps: true,
    collection: 'client_wallets'
  }
);

export const ClientWalletModel =
  (mongoose.models.ClientWallet as mongoose.Model<IClientWallet>) ||
  mongoose.model<IClientWallet>('ClientWallet', clientWalletSchema);
