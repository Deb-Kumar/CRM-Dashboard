import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IClient extends Document {
  _id: Types.ObjectId;
  clientCode: string;
  clientName: string;
  companyName?: string;
  email: string;
  phone: string;
  address?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  assignedCreditLimitMinor: number;
  minBalanceMinor: number;
  allowCreditBooking: boolean;
  autoApproveSpend: boolean;
  currency: string;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const clientSchema = new Schema<IClient>(
  {
    clientCode: { type: String, required: true, unique: true, trim: true },
    clientName: { type: String, required: true, trim: true, maxlength: 120 },
    companyName: { type: String, trim: true, maxlength: 150 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    address: { type: String, trim: true, maxlength: 300 },
    status: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED', 'INACTIVE'],
      default: 'ACTIVE'
    },
    assignedCreditLimitMinor: { type: Number, default: 0, min: 0 },
    minBalanceMinor: { type: Number, default: 0 },
    allowCreditBooking: { type: Boolean, default: true },
    autoApproveSpend: { type: Boolean, default: false },
    currency: { type: String, default: 'INR', uppercase: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'clients'
  }
);

clientSchema.index({ status: 1 });
clientSchema.index({ clientName: 'text', companyName: 'text', clientCode: 'text', email: 'text' });

export const ClientModel =
  (mongoose.models.Client as mongoose.Model<IClient>) ||
  mongoose.model<IClient>('Client', clientSchema);
