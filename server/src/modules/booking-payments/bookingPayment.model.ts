import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { BookingPaymentStatus } from '../bookings/booking.model.js';

export interface IBookingPayment extends Document {
  _id: Types.ObjectId;
  paymentCode: string;
  bookingId: Types.ObjectId;
  clientId: Types.ObjectId;
  companyAccountId: Types.ObjectId;
  amountMinor: number;
  currency: string;
  paymentMethod: string;
  supplierReference?: string;
  status: BookingPaymentStatus;
  paidAt?: Date;
  ledgerTransactionId?: Types.ObjectId;
  notes?: string;
  statusHistory: Array<{
    status: string;
    changedBy: Types.ObjectId;
    changedAt: Date;
    note?: string;
  }>;
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const bookingPaymentSchema = new Schema<IBookingPayment>(
  {
    paymentCode: { type: String, required: true, unique: true, trim: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true },
    companyAccountId: { type: Schema.Types.ObjectId, ref: 'CompanyAccount', required: true },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR', uppercase: true },
    paymentMethod: { type: String, required: true, trim: true },
    supplierReference: { type: String, trim: true },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED'],
      default: 'PENDING'
    },
    paidAt: { type: Date },
    ledgerTransactionId: { type: Schema.Types.ObjectId, ref: 'LedgerTransaction' },
    notes: { type: String, trim: true },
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
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'booking_payments'
  }
);

bookingPaymentSchema.index({ bookingId: 1 });
bookingPaymentSchema.index({ clientId: 1 });
bookingPaymentSchema.index({ companyAccountId: 1 });
bookingPaymentSchema.index({ status: 1, createdAt: -1 });

export const BookingPaymentModel =
  (mongoose.models.BookingPayment as mongoose.Model<IBookingPayment>) ||
  mongoose.model<IBookingPayment>('BookingPayment', bookingPaymentSchema);
