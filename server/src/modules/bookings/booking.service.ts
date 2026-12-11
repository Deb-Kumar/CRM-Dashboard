import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertNonNegativeIntegerMinor, assertPositiveIntegerMinor } from '../../utils/money.js';
import { runInTransaction } from '../../utils/transaction.js';
import { ROLES } from '../../config/constants.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { ClientModel } from '../clients/client.model.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { walletService } from '../wallets/wallet.service.js';
import { SystemSettingModel } from '../settings/systemSetting.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { BookingModel, type BookingType } from './booking.model.js';

export const bookingService = {
  async createBooking(
    input: {
      clientId: string;
      bookingType: BookingType;
      remarks?: string;
      serviceDetails: Record<string, unknown>;
      supplierDetails?: { supplierName?: string; supplierRef?: string; contact?: string };
      bookingAmountMinor: number;
      clientChargeMinor?: number;
      supplierCostMinor?: number;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.bookingAmountMinor, 'bookingAmountMinor');
    const clientChargeMinor = input.clientChargeMinor ?? input.bookingAmountMinor;
    const supplierCostMinor = input.supplierCostMinor ?? 0;
    assertPositiveIntegerMinor(clientChargeMinor, 'clientChargeMinor');
    assertNonNegativeIntegerMinor(supplierCostMinor, 'supplierCostMinor');

    const resolvedRemarks =
      input.remarks?.trim() ||
      (typeof input.serviceDetails?.remarks === 'string'
        ? input.serviceDetails.remarks.trim()
        : undefined);

    if (input.bookingType === 'GENERAL' && (!resolvedRemarks || resolvedRemarks.length < 3)) {
      throw new AppError(
        'Remarks are mandatory (minimum 3 characters) when using funds',
        400,
        'REMARKS_REQUIRED'
      );
    }

    return runInTransaction(async (session) => {
      await walletService.reserveSpendingPower(input.clientId, clientChargeMinor, session);

      const [client, settings] = await Promise.all([
        ClientModel.findById(input.clientId).session(session),
        SystemSettingModel.findOne({ key: 'GLOBAL' }).session(session)
      ]);
      const highValueLimit = settings?.approvalThresholds?.highValueBookingMinor ?? 10000000;
      const shouldAutoApprove =
        input.bookingType === 'GENERAL' &&
        Boolean(client?.autoApproveSpend) &&
        clientChargeMinor < highValueLimit;

      const bookingCode = await generateCode('BK', 'booking', 6, session);
      const profitMarkupMinor = clientChargeMinor - supplierCostMinor;

      const statusHistory: Array<{
        status: string;
        changedBy: string;
        changedAt: Date;
        note: string;
      }> = [
        {
          status: 'REQUESTED',
          changedBy: actor.id,
          changedAt: new Date(),
          note: resolvedRemarks
            ? `${input.bookingType} request: ${resolvedRemarks}`
            : `${input.bookingType} booking requested`
        }
      ];

      if (shouldAutoApprove) {
        statusHistory.push({
          status: 'APPROVED',
          changedBy: actor.id,
          changedAt: new Date(),
          note: 'Auto-approved via client auto-approve setting'
        });
      }

      const [booking] = await BookingModel.create(
        [
          {
            bookingCode,
            clientId: input.clientId,
            bookingType: input.bookingType,
            remarks: resolvedRemarks,
            serviceDetails: input.serviceDetails,
            supplierDetails: input.supplierDetails || {},
            bookingAmountMinor: input.bookingAmountMinor,
            clientChargeMinor,
            supplierCostMinor,
            profitMarkupMinor,
            currency: 'INR',
            paymentStatus: 'PENDING',
            bookingStatus: shouldAutoApprove ? 'APPROVED' : 'REQUESTED',
            isChargedToClient: false,
            statusHistory,
            createdBy: actor.id,
            ...(shouldAutoApprove ? { approvedBy: actor.id } : {})
          }
        ],
        { session }
      );

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: shouldAutoApprove ? 'BOOKING_AUTO_APPROVED' : 'BOOKING_CREATED',
        module: 'BOOKINGS',
        entityType: 'Booking',
        entityId: booking._id.toString(),
        newState: {
          bookingCode: booking.bookingCode,
          bookingType: booking.bookingType,
          bookingStatus: booking.bookingStatus,
          remarks: resolvedRemarks,
          clientChargeMinor
        },
        reason: resolvedRemarks,
        session
      });

      await notificationService.notify({
        recipientRole: 'ACCOUNTS',
        clientId: input.clientId,
        type: shouldAutoApprove ? 'BOOKING_APPROVED' : 'BOOKING_SUBMITTED',
        title: shouldAutoApprove
          ? 'Fund Usage Request Auto-Approved'
          : 'New Fund Usage / Booking Request',
        message: `${booking.bookingCode} requested for INR ${(clientChargeMinor / 100).toFixed(2)}${resolvedRemarks ? ` — ${resolvedRemarks}` : ''}${shouldAutoApprove ? ' (Auto-Approved)' : ''}.`,
        entityType: 'Booking',
        entityId: booking._id.toString(),
        session
      });

      if (shouldAutoApprove) {
        const defaultAcc = await CompanyAccountModel.findOne({ status: 'ACTIVE' })
          .sort({ createdAt: 1 })
          .session(session);
        if (defaultAcc) {
          const result = await this._confirmAndDisburseInSession(
            booking,
            {
              companyAccountId: defaultAcc._id.toString(),
              note: 'Auto-approved and deducted directly from company account'
            },
            actor,
            session
          );
          return result.booking;
        }

        await notificationService.notify({
          clientId: input.clientId,
          recipientRole: 'CLIENT',
          type: 'BOOKING_APPROVED',
          title: 'Fund Request Auto-Approved',
          message: `Your fund request ${booking.bookingCode} has been automatically approved.`,
          entityType: 'Booking',
          entityId: booking._id.toString(),
          session
        });
      }

      return booking;
    });
  },

  async reviewBooking(
    bookingId: string,
    updates: {
      clientChargeMinor?: number;
      supplierCostMinor?: number;
      supplierDetails?: { supplierName?: string; supplierRef?: string; contact?: string };
      note?: string;
    },
    actor: { id: string; role: string }
  ) {
    return runInTransaction(async (session) => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
      if (!['REQUESTED', 'UNDER_REVIEW'].includes(booking.bookingStatus)) {
        throw new AppError(
          `Cannot review booking in status ${booking.bookingStatus}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      if (updates.clientChargeMinor !== undefined && updates.clientChargeMinor !== booking.clientChargeMinor) {
        assertPositiveIntegerMinor(updates.clientChargeMinor, 'clientChargeMinor');
        const diff = updates.clientChargeMinor - booking.clientChargeMinor;
        if (diff > 0) {
          await walletService.reserveSpendingPower(booking.clientId.toString(), diff, session);
        } else {
          await walletService.releaseReservation(booking.clientId.toString(), -diff, session);
        }
        booking.clientChargeMinor = updates.clientChargeMinor;
        booking.bookingAmountMinor = updates.clientChargeMinor;
      }

      if (updates.supplierCostMinor !== undefined) {
        assertNonNegativeIntegerMinor(updates.supplierCostMinor, 'supplierCostMinor');
        booking.supplierCostMinor = updates.supplierCostMinor;
      }

      if (updates.supplierDetails) {
        booking.supplierDetails = {
          ...booking.supplierDetails,
          ...updates.supplierDetails
        };
      }

      booking.profitMarkupMinor = booking.clientChargeMinor - booking.supplierCostMinor;
      booking.bookingStatus = 'UNDER_REVIEW';
      booking.statusHistory.push({
        status: 'UNDER_REVIEW',
        changedBy: actor.id as any,
        changedAt: new Date(),
        note: updates.note || 'Booking under review'
      });

      await booking.save({ session });
      return booking;
    });
  },

  async approveBooking(
    bookingId: string,
    noteOrOptions:
      | string
      | {
          note?: string;
          companyAccountId?: string;
          paymentMethod?: string;
          supplierReference?: string;
          supplierCostMinor?: number;
        }
      | undefined,
    actor: { id: string; role: string }
  ) {
    const options =
      typeof noteOrOptions === 'string' ? { note: noteOrOptions } : noteOrOptions || {};

    return runInTransaction(async (session) => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

      const allowedStatuses = options.companyAccountId
        ? ['REQUESTED', 'UNDER_REVIEW', 'APPROVED']
        : ['REQUESTED', 'UNDER_REVIEW'];
      if (!allowedStatuses.includes(booking.bookingStatus)) {
        throw new AppError(
          `Cannot approve booking in status ${booking.bookingStatus}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      const settings = await SystemSettingModel.findOne({ key: 'GLOBAL' }).session(session);
      const highValueLimit = settings?.approvalThresholds?.highValueBookingMinor ?? 10000000;
      const requireMakerChecker = settings?.approvalThresholds?.requireMakerChecker ?? true;

      if (booking.clientChargeMinor >= highValueLimit && actor.role !== ROLES.ADMIN) {
        throw new AppError(
          `High-value booking (>= INR ${(highValueLimit / 100).toFixed(2)}) requires ADMIN approval`,
          403,
          'ADMIN_APPROVAL_REQUIRED'
        );
      }

      if (
        requireMakerChecker &&
        booking.createdBy.toString() === actor.id &&
        actor.role !== ROLES.ADMIN
      ) {
        throw new AppError(
          'Maker-checker violation: creator cannot approve their own booking',
          403,
          'MAKER_CHECKER_VIOLATION'
        );
      }

      // If a company account is provided, immediately charge client ledger & deduct directly from company account
      if (options.companyAccountId) {
        booking.approvedBy = actor.id as any;
        return this._confirmAndDisburseInSession(
          booking,
          {
            companyAccountId: options.companyAccountId,
            paymentMethod: options.paymentMethod || 'BANK_TRANSFER',
            supplierReference: options.supplierReference,
            note: options.note || 'Approved and deducted directly from company account'
          },
          actor,
          session
        );
      }

      booking.bookingStatus = 'APPROVED';
      booking.approvedBy = actor.id as any;
      booking.statusHistory.push({
        status: 'APPROVED',
        changedBy: actor.id as any,
        changedAt: new Date(),
        note: options.note || 'Booking approved'
      });
      await booking.save({ session });

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'BOOKING_APPROVED',
        module: 'BOOKINGS',
        entityType: 'Booking',
        entityId: booking._id.toString(),
        newState: { bookingStatus: 'APPROVED' },
        reason: options.note,
        session
      });

      await notificationService.notify({
        clientId: booking.clientId.toString(),
        recipientRole: 'CLIENT',
        type: 'BOOKING_APPROVED',
        title: 'Booking Approved',
        message: `Booking ${booking.bookingCode} has been approved and is awaiting confirmation.`,
        entityType: 'Booking',
        entityId: booking._id.toString(),
        session
      });

      return booking;
    });
  },

  async confirmBooking(
    bookingId: string,
    input: {
      supplierCostMinor?: number;
      supplierDetails?: { supplierName?: string; supplierRef?: string; contact?: string };
      companyAccountId?: string;
      paymentMethod?: string;
      supplierReference?: string;
      note?: string;
    },
    actor: { id: string; role: string }
  ) {
    return runInTransaction(async (session) => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

      if (!['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(booking.bookingStatus)) {
        throw new AppError(
          `Booking ${booking.bookingCode} cannot be confirmed from ${booking.bookingStatus}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      const settings = await SystemSettingModel.findOne({ key: 'GLOBAL' }).session(session);
      const highValueLimit = settings?.approvalThresholds?.highValueBookingMinor ?? 10000000;
      if (
        booking.bookingStatus !== 'APPROVED' &&
        booking.clientChargeMinor >= highValueLimit &&
        actor.role !== ROLES.ADMIN
      ) {
        throw new AppError(
          'High-value booking requires ADMIN approval before confirmation',
          403,
          'ADMIN_APPROVAL_REQUIRED'
        );
      }

      return this._confirmAndDisburseInSession(booking, input, actor, session);
    });
  },

  async _confirmAndDisburseInSession(
    booking: any,
    input: {
      supplierCostMinor?: number;
      supplierDetails?: { supplierName?: string; supplierRef?: string; contact?: string };
      companyAccountId?: string;
      paymentMethod?: string;
      supplierReference?: string;
      note?: string;
    },
    actor: { id: string; role: string },
    session: any
  ) {
    if (booking.isChargedToClient) {
      throw new AppError('Booking has already been charged to client', 400, 'ALREADY_CHARGED');
    }

    if (input.supplierCostMinor !== undefined) {
      assertNonNegativeIntegerMinor(input.supplierCostMinor, 'supplierCostMinor');
      booking.supplierCostMinor = input.supplierCostMinor;
    }
    if (input.supplierDetails) {
      booking.supplierDetails = { ...booking.supplierDetails, ...input.supplierDetails };
    }
    booking.profitMarkupMinor = booking.clientChargeMinor - booking.supplierCostMinor;

    const client = await ClientModel.findById(booking.clientId).session(session);
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');
    if (client.status !== 'ACTIVE') {
      throw new AppError('Client is not ACTIVE', 403, 'CLIENT_NOT_ACTIVE');
    }

    // Release reservation & allocate prepaid-first funding split
    await walletService.releaseReservation(
      booking.clientId.toString(),
      booking.clientChargeMinor,
      session
    );
    const { prepaidUsedMinor, creditUsedMinor } = await walletService.computeFundingSplit(
      booking.clientId.toString(),
      booking.clientChargeMinor,
      session
    );

    const entries: Array<{
      coaCode: string;
      companyAccountId?: any;
      clientId?: any;
      debitMinor: number;
      creditMinor: number;
      description: string;
    }> = [];

    if (prepaidUsedMinor > 0) {
      entries.push({
        coaCode: COA_CODES.CLIENT_PREPAID_LIABILITY,
        clientId: booking.clientId,
        debitMinor: prepaidUsedMinor,
        creditMinor: 0,
        description: `Prepaid balance used for ${booking.bookingCode}`
      });
    }
    if (creditUsedMinor > 0) {
      entries.push({
        coaCode: COA_CODES.CLIENT_RECEIVABLES,
        clientId: booking.clientId,
        debitMinor: creditUsedMinor,
        creditMinor: 0,
        description: `Credit receivable charged for ${booking.bookingCode}`
      });
    }

    let companyAcc: any = null;
    if (input.companyAccountId) {
      companyAcc = await CompanyAccountModel.findById(input.companyAccountId).session(session);
      if (!companyAcc || companyAcc.status !== 'ACTIVE') {
        throw new AppError('Active company payment account required', 400, 'INVALID_ACCOUNT');
      }
      const companyCoaCode =
        companyAcc.accountType === 'BANK'
          ? COA_CODES.COMPANY_BANK
          : companyAcc.accountType === 'CASH'
            ? COA_CODES.COMPANY_CASH
            : COA_CODES.COMPANY_OTHER;

      // Single-transaction direct deduction from Company Bank/Cash Account (no extra supplier transaction)
      entries.push({
        coaCode: companyCoaCode,
        companyAccountId: companyAcc._id,
        debitMinor: 0,
        creditMinor: booking.clientChargeMinor,
        description: `Deducted from ${companyAcc.accountCode} (${companyAcc.accountName}) for ${booking.bookingCode}`
      });
    } else {
      entries.push({
        coaCode: COA_CODES.BOOKING_REVENUE,
        debitMinor: 0,
        creditMinor: booking.clientChargeMinor,
        description: `Booking revenue for ${booking.bookingCode}`
      });

      if (booking.supplierCostMinor > 0) {
        entries.push({
          coaCode: COA_CODES.BOOKING_COST_OF_SALES,
          debitMinor: booking.supplierCostMinor,
          creditMinor: 0,
          description: `Supplier cost accrued for ${booking.bookingCode}`
        });
        entries.push({
          coaCode: COA_CODES.SUPPLIER_PAYABLES,
          debitMinor: 0,
          creditMinor: booking.supplierCostMinor,
          description: `Supplier payable for ${booking.bookingCode}`
        });
      }
    }

    const txn = await ledgerService.postTransaction(
      {
        idempotencyKey: `booking-confirm:${booking._id.toString()}`,
        transactionType: 'BOOKING_CHARGE',
        referenceType: 'Booking',
        referenceId: booking.bookingCode,
        description: `${booking.bookingCode} for ${client.clientCode}${booking.remarks ? ` (${booking.remarks})` : ''}${companyAcc ? ` — via ${companyAcc.accountCode}` : ''}`,
        currency: booking.currency,
        createdBy: actor.id,
        approvedBy: booking.approvedBy?.toString() || actor.id,
        entries
      },
      session
    );

    booking.fundingBreakdown = { prepaidUsedMinor, creditUsedMinor };
    booking.isChargedToClient = true;
    booking.chargeTransactionId = txn._id;
    booking.bookingStatus = 'CONFIRMED';
    booking.approvedBy = booking.approvedBy || (actor.id as any);
    booking.confirmedBy = actor.id as any;
    if (companyAcc) {
      booking.paidToSupplierMinor = booking.clientChargeMinor;
      booking.paymentStatus = 'PAID';
    }
    booking.statusHistory.push({
      status: 'CONFIRMED',
      changedBy: actor.id as any,
      changedAt: new Date(),
      note:
        input.note ||
        (companyAcc
          ? `Approved and deducted from ${companyAcc.accountCode}`
          : 'Booking confirmed and charged to client ledger')
    });

    await booking.save({ session });

    const payment = null;
    const disbursementTransaction = null;

    const postWallet = await walletService.getWalletSummary(booking.clientId.toString(), session);
    if (postWallet.assignedCreditLimitMinor > 0 && postWallet.availableCreditMinor === 0) {
      await notificationService.notify({
        clientId: booking.clientId.toString(),
        recipientRole: 'CLIENT',
        type: 'CREDIT_LIMIT_REACHED',
        title: 'Credit Limit Reached',
        message: `Your assigned credit limit has been fully utilized.`,
        entityType: 'Client',
        entityId: booking.clientId.toString(),
        session
      });
    }

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'BOOKING_CONFIRMED',
      module: 'BOOKINGS',
      entityType: 'Booking',
      entityId: booking._id.toString(),
      newState: {
        bookingStatus: 'CONFIRMED',
        paymentStatus: booking.paymentStatus,
        fundingBreakdown: booking.fundingBreakdown,
        supplierCostMinor: booking.supplierCostMinor,
        chargeTransactionId: txn._id.toString()
      },
      session
    });

    await notificationService.notify({
      clientId: booking.clientId.toString(),
      recipientRole: 'CLIENT',
      type: 'BOOKING_CONFIRMED',
      title: 'Request Approved & Processed',
      message: `${booking.bookingCode} has been processed.`,
      entityType: 'Booking',
      entityId: booking._id.toString(),
      session
    });

    return { booking, transaction: txn, disbursementTransaction, payment };
  },

  async completeBooking(bookingId: string, actor: { id: string; role: string }) {
    const booking = await BookingModel.findById(bookingId);
    if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
    if (booking.bookingStatus !== 'CONFIRMED') {
      throw new AppError('Only CONFIRMED bookings can be completed', 400, 'INVALID_STATUS_TRANSITION');
    }
    booking.bookingStatus = 'COMPLETED';
    booking.statusHistory.push({
      status: 'COMPLETED',
      changedBy: actor.id as any,
      changedAt: new Date(),
      note: 'Service completed'
    });
    await booking.save();
    return booking;
  },

  async rejectBooking(
    bookingId: string,
    reason: string,
    actor: { id: string; role: string }
  ) {
    if (!reason || reason.trim().length < 3) {
      throw new AppError('Rejection reason is required', 400, 'REASON_REQUIRED');
    }

    return runInTransaction(async (session) => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
      if (!['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(booking.bookingStatus)) {
        throw new AppError(
          `Cannot reject booking in status ${booking.bookingStatus}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }
      if (booking.isChargedToClient) {
        throw new AppError(
          'Cannot reject an already charged booking; use an authorized ledger reversal if needed',
          400,
          'ALREADY_CHARGED'
        );
      }

      await walletService.releaseReservation(
        booking.clientId.toString(),
        booking.clientChargeMinor,
        session
      );

      booking.bookingStatus = 'REJECTED';
      booking.rejectionReason = reason;
      booking.statusHistory.push({
        status: 'REJECTED',
        changedBy: actor.id as any,
        changedAt: new Date(),
        note: reason
      });
      await booking.save({ session });

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'BOOKING_REJECTED',
        module: 'BOOKINGS',
        entityType: 'Booking',
        entityId: booking._id.toString(),
        newState: { bookingStatus: 'REJECTED' },
        reason,
        session
      });

      await notificationService.notify({
        clientId: booking.clientId.toString(),
        recipientRole: 'CLIENT',
        type: 'BOOKING_REJECTED',
        title: 'Booking Rejected',
        message: `Booking ${booking.bookingCode} was rejected: ${reason}`,
        entityType: 'Booking',
        entityId: booking._id.toString(),
        session
      });

      return booking;
    });
  },

  async cancelBooking(
    bookingId: string,
    reason: string,
    actor: { id: string; role: string }
  ) {
    if (!reason || reason.trim().length < 3) {
      throw new AppError('Cancellation reason is required', 400, 'REASON_REQUIRED');
    }

    return runInTransaction(async (session) => {
      const booking = await BookingModel.findById(bookingId).session(session);
      if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');

      if (['CANCELLED', 'REJECTED'].includes(booking.bookingStatus)) {
        throw new AppError(
          `Booking ${booking.bookingCode} is already ${booking.bookingStatus}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      if (booking.isChargedToClient) {
        throw new AppError(
          'Charged requests cannot be cancelled directly; use an authorized ledger reversal if needed',
          400,
          'ALREADY_CHARGED'
        );
      }

      await walletService.releaseReservation(
        booking.clientId.toString(),
        booking.clientChargeMinor,
        session
      );
      booking.bookingStatus = 'CANCELLED';
      booking.paymentStatus = 'CANCELLED';
      booking.cancellationReason = reason;
      booking.statusHistory.push({
        status: 'CANCELLED',
        changedBy: actor.id as any,
        changedAt: new Date(),
        note: reason
      });
      await booking.save({ session });

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'BOOKING_CANCELLED',
        module: 'BOOKINGS',
        entityType: 'Booking',
        entityId: booking._id.toString(),
        newState: { bookingStatus: 'CANCELLED' },
        reason,
        session
      });

      return { booking };
    });
  },

  async listBookings(filters: {
    clientId?: string;
    bookingType?: string;
    bookingStatus?: string;
    paymentStatus?: string;
    search?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.clientId) query.clientId = filters.clientId;
    if (filters.bookingType) query.bookingType = filters.bookingType;
    if (filters.bookingStatus) query.bookingStatus = filters.bookingStatus;
    if (filters.paymentStatus) query.paymentStatus = filters.paymentStatus;
    if (filters.search) {
      query.$or = [
        { bookingCode: { $regex: filters.search, $options: 'i' } },
        { remarks: { $regex: filters.search, $options: 'i' } },
        { 'supplierDetails.supplierName': { $regex: filters.search, $options: 'i' } }
      ];
    }

    const [items, total] = await Promise.all([
      BookingModel.find(query)
        .sort({ createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('clientId', 'clientCode clientName companyName')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .lean(),
      BookingModel.countDocuments(query)
    ]);

    return { items, total };
  },

  async getBookingById(bookingId: string, restrictClientId?: string) {
    const booking = await BookingModel.findById(bookingId)
      .populate('clientId', 'clientCode clientName companyName email')
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email')
      .lean();
    if (!booking) throw new AppError('Booking not found', 404, 'NOT_FOUND');
    if (restrictClientId && booking.clientId._id.toString() !== restrictClientId) {
      throw new AppError('Access to another client booking is forbidden', 403, 'FORBIDDEN');
    }
    return booking;
  }
};
