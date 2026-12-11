import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type BookingType = 'GENERAL' | 'HOTEL' | 'FLIGHT' | 'OTHER';
export type BookingStatus =
  | 'REQUESTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'FAILED';

export type BookingPaymentStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'PROCESSING'
  | 'PAID'
  | 'FAILED'
  | 'CANCELLED';

export interface IBooking extends Document {
  _id: Types.ObjectId;
  bookingCode: string;
  clientId: Types.ObjectId;
  bookingType: BookingType;
  remarks?: string;
  serviceDetails: Record<string, unknown>;
  supplierDetails: {
    supplierName?: string;
    supplierRef?: string;
    contact?: string;
  };
  bookingAmountMinor: number;
  clientChargeMinor: number;
  supplierCostMinor: number;
  profitMarkupMinor: number;
  currency: string;
  fundingBreakdown: {
    prepaidUsedMinor: number;
    creditUsedMinor: number;
  };
  paymentStatus: BookingPaymentStatus;
  bookingStatus: BookingStatus;
  isChargedToClient: boolean;
  chargeTransactionId?: Types.ObjectId;
  statusHistory: Array<{
    status: string;
    changedBy: Types.ObjectId;
    changedAt: Date;
    note?: string;
  }>;
  cancellationReason?: string;
  rejectionReason?: string;
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  confirmedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    bookingCode: { type: String, required: true, unique: true, trim: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
    bookingType: {
      type: String,
      required: true,
      enum: ['GENERAL', 'HOTEL', 'FLIGHT', 'OTHER'],
      default: 'GENERAL'
    },
    remarks: { type: String, trim: true, maxlength: 500 },
    serviceDetails: { type: Schema.Types.Mixed, default: {} },
    supplierDetails: {
      supplierName: { type: String, trim: true },
      supplierRef: { type: String, trim: true },
      contact: { type: String, trim: true }
    },
    bookingAmountMinor: { type: Number, required: true, min: 1 },
    clientChargeMinor: { type: Number, required: true, min: 1 },
    supplierCostMinor: { type: Number, required: true, min: 0 },
    profitMarkupMinor: { type: Number, required: true },
    currency: { type: String, default: 'INR', uppercase: true },
    fundingBreakdown: {
      prepaidUsedMinor: { type: Number, default: 0, min: 0 },
      creditUsedMinor: { type: Number, default: 0, min: 0 }
    },
    paymentStatus: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED'],
      default: 'PENDING'
    },
    bookingStatus: {
      type: String,
      enum: [
        'REQUESTED',
        'UNDER_REVIEW',
        'APPROVED',
        'CONFIRMED',
        'COMPLETED',
        'REJECTED',
        'CANCELLED',
        'FAILED'
      ],
      default: 'REQUESTED'
    },
    isChargedToClient: { type: Boolean, default: false },
    chargeTransactionId: { type: Schema.Types.ObjectId, ref: 'LedgerTransaction' },
    statusHistory: {
      type: [
        {
          status: { type: String, required: true },
          changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          changedAt: { type: Date, default: Date.now },
          note: { type: String }
        }
      ],
      default: []
    },
    cancellationReason: { type: String, trim: true },
    rejectionReason: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'bookings'
  }
);

bookingSchema.index({ clientId: 1, bookingStatus: 1 });
bookingSchema.index({ bookingType: 1, bookingStatus: 1 });
bookingSchema.index({ paymentStatus: 1 });
bookingSchema.index({ createdAt: -1 });

export const BookingModel =
  (mongoose.models.Booking as mongoose.Model<IBooking>) ||
  mongoose.model<IBooking>('Booking', bookingSchema);
