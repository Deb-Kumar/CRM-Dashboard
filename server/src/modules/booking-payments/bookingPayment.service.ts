import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertPositiveIntegerMinor } from '../../utils/money.js';
import { runInTransaction } from '../../utils/transaction.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { BookingModel } from '../bookings/booking.model.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { BookingPaymentModel } from './bookingPayment.model.js';

export const bookingPaymentService = {
  async createPayment(
    input: {
      bookingId: string;
      companyAccountId: string;
      amountMinor: number;
      paymentMethod: string;
      supplierReference?: string;
      notes?: string;
      executeImmediately?: boolean;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.amountMinor, 'amountMinor');

    return runInTransaction(async (session) => {
      const [booking, companyAcc] = await Promise.all([
        BookingModel.findById(input.bookingId).session(session),
        CompanyAccountModel.findById(input.companyAccountId).session(session)
      ]);
      if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
      if (!['CONFIRMED', 'COMPLETED'].includes(booking.bookingStatus)) {
        throw new AppError(
          'Supplier payment can only be processed for CONFIRMED or COMPLETED bookings',
          400,
          'BOOKING_NOT_CONFIRMED'
        );
      }
      if (!companyAcc || companyAcc.status !== 'ACTIVE') {
        throw new AppError('Active company payment account required', 400, 'INVALID_ACCOUNT');
      }

      const existingPaid = await BookingPaymentModel.aggregate([
        { $match: { bookingId: booking._id, status: 'PAID' } },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } }
      ]).session(session);
      const alreadyPaid = existingPaid[0]?.total ?? 0;

      if (alreadyPaid + input.amountMinor > booking.supplierCostMinor) {
        throw new AppError(
          `Supplier payment exceeds remaining supplier cost (${booking.supplierCostMinor - alreadyPaid} paise remaining)`,
          400,
          'EXCEEDS_SUPPLIER_COST'
        );
      }

      const paymentCode = await generateCode('PAY', 'booking_payment', 6, session);
      const [payment] = await BookingPaymentModel.create(
        [
          {
            paymentCode,
            bookingId: booking._id,
            clientId: booking.clientId,
            companyAccountId: companyAcc._id,
            amountMinor: input.amountMinor,
            currency: booking.currency,
            paymentMethod: input.paymentMethod,
            supplierReference: input.supplierReference,
            status: 'PENDING',
            notes: input.notes,
            statusHistory: [
              {
                status: 'PENDING',
                changedBy: actor.id,
                changedAt: new Date(),
                note: 'Supplier payment created'
              }
            ],
            createdBy: actor.id
          }
        ],
        { session }
      );

      if (input.executeImmediately) {
        return this._markPaidInternal(payment._id.toString(), input.supplierReference, actor, session);
      }

      return payment;
    });
  },

  async updateStatus(
    paymentId: string,
    targetStatus: 'APPROVED' | 'PROCESSING' | 'PAID' | 'FAILED' | 'CANCELLED',
    input: { supplierReference?: string; note?: string },
    actor: { id: string; role: string }
  ) {
    return runInTransaction(async (session) => {
      if (targetStatus === 'PAID') {
        return this._markPaidInternal(paymentId, input.supplierReference, actor, session);
      }

      const payment = await BookingPaymentModel.findById(paymentId).session(session);
      if (!payment) throw new AppError('Booking payment not found', 404, 'NOT_FOUND');
      if (['PAID', 'CANCELLED'].includes(payment.status)) {
        throw new AppError(
          `Cannot transition payment from ${payment.status} to ${targetStatus}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      payment.status = targetStatus;
      if (targetStatus === 'APPROVED') payment.approvedBy = actor.id as any;
      if (input.supplierReference) payment.supplierReference = input.supplierReference;
      payment.statusHistory.push({
        status: targetStatus,
        changedBy: actor.id as any,
        changedAt: new Date(),
        note: input.note || `Payment marked ${targetStatus}`
      });
      await payment.save({ session });

      if (targetStatus === 'FAILED' || targetStatus === 'CANCELLED') {
        const booking = await BookingModel.findById(payment.bookingId).session(session);
        if (booking && booking.paymentStatus !== 'PAID') {
          booking.paymentStatus = targetStatus;
          await booking.save({ session });
        }
      }

      return payment;
    });
  },

  async _markPaidInternal(
    paymentId: string,
    supplierReference: string | undefined,
    actor: { id: string; role: string },
    session: any
  ) {
    const payment = await BookingPaymentModel.findById(paymentId).session(session);
    if (!payment) throw new AppError('Booking payment not found', 404, 'NOT_FOUND');
    if (payment.status === 'PAID') {
      throw new AppError('Payment is already marked PAID', 400, 'ALREADY_PAID');
    }

    const [booking, companyAcc] = await Promise.all([
      BookingModel.findById(payment.bookingId).session(session),
      CompanyAccountModel.findById(payment.companyAccountId).session(session)
    ]);
    if (!booking || !companyAcc) {
      throw new AppError('Associated booking or company account missing', 404, 'NOT_FOUND');
    }

    const coaCode =
      companyAcc.accountType === 'BANK'
        ? COA_CODES.COMPANY_BANK
        : companyAcc.accountType === 'CASH'
          ? COA_CODES.COMPANY_CASH
          : COA_CODES.COMPANY_OTHER;

    const txn = await ledgerService.postTransaction(
      {
        idempotencyKey: `booking-payment-paid:${payment._id.toString()}`,
        transactionType: 'SUPPLIER_PAYMENT',
        referenceType: 'BookingPayment',
        referenceId: payment.paymentCode,
        description: `Supplier payout ${payment.paymentCode} for booking ${booking.bookingCode}`,
        currency: payment.currency,
        createdBy: actor.id,
        approvedBy: actor.id,
        entries: [
          {
            coaCode: COA_CODES.SUPPLIER_PAYABLES,
            debitMinor: payment.amountMinor,
            creditMinor: 0,
            description: `Settled supplier payable for ${booking.bookingCode}`
          },
          {
            coaCode,
            companyAccountId: companyAcc._id,
            debitMinor: 0,
            creditMinor: payment.amountMinor,
            description: `Paid supplier from ${companyAcc.accountName}`
          }
        ]
      },
      session
    );

    payment.status = 'PAID';
    payment.paidAt = new Date();
    payment.approvedBy = payment.approvedBy || (actor.id as any);
    if (supplierReference) payment.supplierReference = supplierReference;
    payment.ledgerTransactionId = txn._id;
    payment.statusHistory.push({
      status: 'PAID',
      changedBy: actor.id as any,
      changedAt: new Date(),
      note: 'Supplier payout executed and posted to ledger'
    });
    await payment.save({ session });

    const totalPaidAgg = await BookingPaymentModel.aggregate([
      { $match: { bookingId: booking._id, status: 'PAID' } },
      { $group: { _id: null, total: { $sum: '$amountMinor' } } }
    ]).session(session);
    const totalPaid = totalPaidAgg[0]?.total ?? 0;

    booking.paymentStatus = totalPaid >= booking.supplierCostMinor ? 'PAID' : 'PROCESSING';
    await booking.save({ session });

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'SUPPLIER_PAYMENT_PAID',
      module: 'BOOKING_PAYMENTS',
      entityType: 'BookingPayment',
      entityId: payment._id.toString(),
      newState: {
        paymentCode: payment.paymentCode,
        amountMinor: payment.amountMinor,
        bookingCode: booking.bookingCode,
        ledgerTransactionId: txn._id.toString()
      },
      session
    });

    await notificationService.notify({
      recipientRole: 'ADMIN',
      clientId: booking.clientId.toString(),
      type: 'PAYMENT_COMPLETED',
      title: 'Supplier Payment Completed',
      message: `Supplier payment ${payment.paymentCode} (INR ${(payment.amountMinor / 100).toFixed(2)}) paid for ${booking.bookingCode}.`,
      entityType: 'BookingPayment',
      entityId: payment._id.toString(),
      session
    });

    return { payment, transaction: txn };
  },

  async listPayments(filters: {
    bookingId?: string;
    clientId?: string;
    companyAccountId?: string;
    status?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.bookingId) query.bookingId = filters.bookingId;
    if (filters.clientId) query.clientId = filters.clientId;
    if (filters.companyAccountId) query.companyAccountId = filters.companyAccountId;
    if (filters.status) query.status = filters.status;

    const [items, total] = await Promise.all([
      BookingPaymentModel.find(query)
        .sort({ createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('bookingId', 'bookingCode bookingType bookingStatus supplierCostMinor')
        .populate('clientId', 'clientCode clientName')
        .populate('companyAccountId', 'accountCode accountName')
        .lean(),
      BookingPaymentModel.countDocuments(query)
    ]);

    return { items, total };
  }
};
