import { Types } from 'mongoose';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { maskAccountNumber } from '../company-accounts/companyAccount.service.js';
import { ClientModel } from '../clients/client.model.js';
import { ClientWalletModel } from '../wallets/clientWallet.model.js';
import { walletService } from '../wallets/wallet.service.js';
import { LedgerTransactionModel } from '../ledger/ledgerTransaction.model.js';
import { LedgerEntryModel } from '../ledger/ledgerEntry.model.js';
import { DepositModel } from '../deposits/deposit.model.js';
import { BookingModel } from '../bookings/booking.model.js';
import { BookingPaymentModel } from '../booking-payments/bookingPayment.model.js';
import { ApprovalRequestModel } from '../approvals/approvalRequest.model.js';

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function buildDateMatch(startDate?: string, endDate?: string) {
  if (!startDate && !endDate) return undefined;
  const range: Record<string, Date> = {};
  if (startDate) range.$gte = new Date(startDate);
  if (endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return range;
}

export const reportService = {
  async getAdminDashboard() {
    const [
      accounts,
      walletsAgg,
      clientsCount,
      bookingsAgg,
      depositsAgg,
      pendingDeposits,
      pendingBookings,
      pendingApprovals,
      recentTransactions,
      clients,
      monthlyAgg
    ] = await Promise.all([
      CompanyAccountModel.find({ status: 'ACTIVE' }).lean(),
      ClientWalletModel.aggregate([
        {
          $group: {
            _id: null,
            totalPrepaid: { $sum: '$prepaidBalanceMinor' },
            totalReceivables: { $sum: '$outstandingReceivableMinor' }
          }
        }
      ]),
      ClientModel.countDocuments({ status: 'ACTIVE' }),
      BookingModel.aggregate([
        {
          $group: {
            _id: null,
            totalBookings: { $sum: 1 },
            totalBookingRevenueMinor: {
              $sum: { $cond: ['$isChargedToClient', '$clientChargeMinor', 0] }
            },
            totalBookingExpensesMinor: {
              $sum: { $cond: ['$isChargedToClient', '$supplierCostMinor', 0] }
            }
          }
        }
      ]),
      DepositModel.aggregate([
        { $match: { status: 'APPROVED' } },
        { $group: { _id: null, total: { $sum: '$amountMinor' }, count: { $sum: 1 } } }
      ]),
      DepositModel.countDocuments({ status: { $in: ['REQUESTED', 'UNDER_REVIEW'] } }),
      BookingModel.countDocuments({ bookingStatus: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] } }),
      ApprovalRequestModel.countDocuments({ status: 'PENDING' }),
      LedgerTransactionModel.find({ status: 'POSTED' })
        .sort({ transactionDate: -1, createdAt: -1 })
        .limit(10)
        .lean(),
      ClientModel.find().sort({ createdAt: -1 }).limit(10).lean(),
      LedgerTransactionModel.aggregate([
        {
          $match: {
            status: 'POSTED',
            transactionDate: { $gte: new Date(Date.now() - 180 * 86400000) }
          }
        },
        {
          $group: {
            _id: {
              year: { $year: '$transactionDate' },
              month: { $month: '$transactionDate' },
              type: '$transactionType'
            },
            totalMinor: { $sum: '$totalDebitMinor' }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } }
      ])
    ]);

    let totalBankBalanceMinor = 0;
    let totalCashBalanceMinor = 0;
    let totalOtherBalanceMinor = 0;

    for (const acc of accounts) {
      if (acc.accountType === 'BANK') totalBankBalanceMinor += acc.currentBalanceMinor;
      else if (acc.accountType === 'CASH') totalCashBalanceMinor += acc.currentBalanceMinor;
      else totalOtherBalanceMinor += acc.currentBalanceMinor;
    }

    const totalCompanyFundsMinor =
      totalBankBalanceMinor + totalCashBalanceMinor + totalOtherBalanceMinor;
    const totalClientPrepaidMinor = walletsAgg[0]?.totalPrepaid ?? 0;
    const totalClientReceivablesMinor = walletsAgg[0]?.totalReceivables ?? 0;

    const totalAssignedCreditAgg = await ClientModel.aggregate([
      { $match: { status: 'ACTIVE' } },
      { $group: { _id: null, totalCreditLimit: { $sum: '$assignedCreditLimitMinor' } } }
    ]);
    const totalAssignedCreditLimitMinor = totalAssignedCreditAgg[0]?.totalCreditLimit ?? 0;

    const clientOverview = await Promise.all(
      clients.map(async (c) => {
        const wallet = await walletService.getWalletSummary(c._id.toString());
        return {
          _id: c._id,
          clientCode: c.clientCode,
          clientName: c.clientName,
          companyName: c.companyName,
          status: c.status,
          ...wallet
        };
      })
    );

    // Format monthly chart series
    const monthMap = new Map<
      string,
      { month: string; deposits: number; bookings: number }
    >();
    for (const row of monthlyAgg) {
      const key = `${row._id.year}-${String(row._id.month).padStart(2, '0')}`;
      const cur = monthMap.get(key) ?? {
        month: key,
        deposits: 0,
        bookings: 0
      };
      const major = Math.round(row.totalMinor / 100);
      if (row._id.type === 'DEPOSIT') cur.deposits += major;
      else if (row._id.type === 'BOOKING_CHARGE') cur.bookings += major;
      monthMap.set(key, cur);
    }

    return {
      stats: {
        totalCompanyFundsMinor,
        totalBankBalanceMinor,
        totalCashBalanceMinor,
        totalOtherBalanceMinor,
        totalClientPrepaidMinor,
        totalOutstandingClientCreditMinor: totalClientReceivablesMinor,
        totalClientReceivablesMinor,
        totalAssignedCreditLimitMinor,
        activeClientsCount: clientsCount,
        totalBookings: bookingsAgg[0]?.totalBookings ?? 0,
        totalBookingRevenueMinor: bookingsAgg[0]?.totalBookingRevenueMinor ?? 0,
        totalBookingExpensesMinor: bookingsAgg[0]?.totalBookingExpensesMinor ?? 0,
        totalDepositsMinor: depositsAgg[0]?.total ?? 0,
        pendingApprovals: {
          deposits: pendingDeposits,
          bookings: pendingBookings,
          approvalRequests: pendingApprovals,
          total:
            pendingDeposits +
            pendingBookings +
            pendingApprovals
        }
      },
      accountBalances: accounts.map((a) => ({
        _id: a._id,
        accountCode: a.accountCode,
        accountName: a.accountName,
        accountType: a.accountType,
        currentBalanceMinor: a.currentBalanceMinor
      })),
      clientOverview,
      recentTransactions,
      monthlyAnalytics: Array.from(monthMap.values())
    };
  },

  async getAccountsDashboard() {
    const today = startOfToday();

    const [
      accounts,
      walletsAgg,
      todayDeposits,
      todayPayments,
      pendingDepositsCount,
      pendingBookingsCount,
      recentTransactions,
      dailyActivityAgg
    ] = await Promise.all([
      CompanyAccountModel.find({ status: 'ACTIVE' }).lean(),
      ClientWalletModel.aggregate([
        {
          $group: {
            _id: null,
            totalPrepaid: { $sum: '$prepaidBalanceMinor' },
            totalReceivables: { $sum: '$outstandingReceivableMinor' }
          }
        }
      ]),
      DepositModel.aggregate([
        { $match: { status: 'APPROVED', approvedAt: { $gte: today } } },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } }
      ]),
      BookingPaymentModel.aggregate([
        { $match: { status: 'PAID', paidAt: { $gte: today } } },
        { $group: { _id: null, total: { $sum: '$amountMinor' } } }
      ]),
      DepositModel.countDocuments({ status: { $in: ['REQUESTED', 'UNDER_REVIEW'] } }),
      BookingModel.countDocuments({ bookingStatus: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] } }),
      LedgerTransactionModel.find({ status: 'POSTED' })
        .sort({ transactionDate: -1, createdAt: -1 })
        .limit(10)
        .lean(),
      LedgerTransactionModel.aggregate([
        {
          $match: {
            status: 'POSTED',
            transactionDate: { $gte: new Date(Date.now() - 14 * 86400000) }
          }
        },
        {
          $group: {
            _id: {
              day: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } },
              type: '$transactionType'
            },
            totalMinor: { $sum: '$totalDebitMinor' }
          }
        },
        { $sort: { '_id.day': 1 } }
      ])
    ]);

    const totalCompanyFundsMinor = accounts.reduce((s, a) => s + a.currentBalanceMinor, 0);

    const chartMap = new Map<
      string,
      { date: string; deposits: number; payouts: number }
    >();
    for (const row of dailyActivityAgg) {
      const day = row._id.day;
      const cur = chartMap.get(day) ?? { date: day, deposits: 0, payouts: 0 };
      const major = Math.round(row.totalMinor / 100);
      if (row._id.type === 'DEPOSIT') cur.deposits += major;
      else if (row._id.type === 'SUPPLIER_PAYMENT') cur.payouts += major;
      chartMap.set(day, cur);
    }

    return {
      stats: {
        totalCompanyFundsMinor,
        totalClientPrepaidMinor: walletsAgg[0]?.totalPrepaid ?? 0,
        outstandingClientCreditMinor: walletsAgg[0]?.totalReceivables ?? 0,
        todayDepositsMinor: todayDeposits[0]?.total ?? 0,
        todayBookingPaymentsMinor: todayPayments[0]?.total ?? 0,
        pendingDepositsCount,
        pendingBookingsCount
      },
      accountBalances: accounts.map((a) => ({
        _id: a._id,
        accountCode: a.accountCode,
        accountName: a.accountName,
        accountType: a.accountType,
        currentBalanceMinor: a.currentBalanceMinor
      })),
      recentTransactions,
      activityChart: Array.from(chartMap.values())
    };
  },

  async getClientDashboard(clientId: string) {
    const cid = new Types.ObjectId(clientId);
    const [wallet, bookingsAgg, recentEntryIds] = await Promise.all([
      walletService.getWalletSummary(clientId),
      BookingModel.aggregate([
        { $match: { clientId: cid } },
        {
          $group: {
            _id: null,
            totalBookings: { $sum: 1 },
            pendingBookings: {
              $sum: {
                $cond: [{ $in: ['$bookingStatus', ['REQUESTED', 'UNDER_REVIEW', 'APPROVED']] }, 1, 0]
              }
            },
            confirmedBookings: {
              $sum: {
                $cond: [{ $in: ['$bookingStatus', ['CONFIRMED', 'COMPLETED']] }, 1, 0]
              }
            },
            totalAmountUsedMinor: {
              $sum: { $cond: ['$isChargedToClient', '$clientChargeMinor', 0] }
            }
          }
        }
      ]),
      LedgerEntryModel.distinct('transactionId', { clientId: cid })
    ]);

    const recentTransactions = await LedgerTransactionModel.find({
      _id: { $in: recentEntryIds }
    })
      .sort({ transactionDate: -1, createdAt: -1 })
      .limit(10)
      .lean();

    return {
      wallet,
      stats: {
        availablePrepaidMinor: wallet.prepaidBalanceMinor,
        assignedCreditLimitMinor: wallet.assignedCreditLimitMinor,
        availableCreditMinor: wallet.availableCreditMinor,
        outstandingReceivableMinor: wallet.outstandingReceivableMinor,
        reservedAmountMinor: wallet.reservedAmountMinor,
        totalAvailableSpendingPowerMinor: wallet.totalAvailableSpendingPowerMinor,
        totalAmountUsedMinor: bookingsAgg[0]?.totalAmountUsedMinor ?? 0,
        totalBookings: bookingsAgg[0]?.totalBookings ?? 0,
        pendingBookings: bookingsAgg[0]?.pendingBookings ?? 0,
        confirmedBookings: bookingsAgg[0]?.confirmedBookings ?? 0
      },
      recentTransactions
    };
  },

  async getProfitAndLoss(startDate?: string, endDate?: string) {
    const dateRange = buildDateMatch(startDate, endDate);
    const match: Record<string, unknown> = {};
    if (dateRange) match.transactionDate = dateRange;

    const agg = await LedgerEntryModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$coaCode',
          totalDebit: { $sum: '$debitMinor' },
          totalCredit: { $sum: '$creditMinor' }
        }
      }
    ]);

    const byCode = new Map<string, { debit: number; credit: number }>();
    for (const row of agg) {
      byCode.set(row._id, { debit: row.totalDebit, credit: row.totalCredit });
    }

    const bookingRevenueMinor =
      (byCode.get(COA_CODES.BOOKING_REVENUE)?.credit ?? 0) -
      (byCode.get(COA_CODES.BOOKING_REVENUE)?.debit ?? 0);
    const netRevenueMinor = bookingRevenueMinor;

    const bookingCostMinor =
      (byCode.get(COA_CODES.BOOKING_COST_OF_SALES)?.debit ?? 0) -
      (byCode.get(COA_CODES.BOOKING_COST_OF_SALES)?.credit ?? 0);
    const grossProfitMinor = netRevenueMinor - bookingCostMinor;

    const expenseCodes = [
      { code: COA_CODES.EXPENSE_OFFICE, name: 'Office Expenses' },
      { code: COA_CODES.EXPENSE_EMPLOYEE, name: 'Employee Expenses' },
      { code: COA_CODES.EXPENSE_TRAVEL, name: 'Travel Expenses' },
      { code: COA_CODES.EXPENSE_BANK_CHARGES, name: 'Bank Charges' },
      { code: COA_CODES.EXPENSE_OPERATIONAL, name: 'Operational Expenses' },
      { code: COA_CODES.EXPENSE_OTHER, name: 'Other Expenses' },
      { code: COA_CODES.EXCEPTIONAL_ADJUSTMENT, name: 'Exceptional Adjustments' }
    ];

    const operatingExpenses = expenseCodes.map((ec) => {
      const row = byCode.get(ec.code);
      return {
        code: ec.code,
        name: ec.name,
        amountMinor: (row?.debit ?? 0) - (row?.credit ?? 0)
      };
    });

    const totalOperatingExpensesMinor = operatingExpenses.reduce(
      (s, e) => s + e.amountMinor,
      0
    );
    const netProfitMinor = grossProfitMinor - totalOperatingExpensesMinor;

    return {
      bookingRevenueMinor,
      netRevenueMinor,
      bookingCostMinor,
      grossProfitMinor,
      operatingExpenses,
      totalOperatingExpensesMinor,
      netProfitMinor
    };
  },

  async generateReportRows(
    reportType: string,
    filters: {
      startDate?: string;
      endDate?: string;
      clientId?: string;
      companyAccountId?: string;
      transactionType?: string;
      status?: string;
      referenceId?: string;
    }
  ): Promise<{ title: string; columns: string[]; rows: Array<Record<string, string | number>> }> {
    const dateRange = buildDateMatch(filters.startDate, filters.endDate);

    switch (reportType) {
      case 'daily-transactions':
      case 'monthly-transactions': {
        const q: Record<string, unknown> = {};
        if (dateRange) q.transactionDate = dateRange;
        if (filters.transactionType) q.transactionType = filters.transactionType;
        if (filters.status) q.status = filters.status;
        if (filters.referenceId) q.referenceId = { $regex: filters.referenceId, $options: 'i' };
        if (filters.clientId) {
          const txIds = await LedgerEntryModel.distinct('transactionId', {
            clientId: new Types.ObjectId(filters.clientId)
          });
          q._id = { $in: txIds };
        }
        const txns = await LedgerTransactionModel.find(q).sort({ transactionDate: -1 }).limit(1000).lean();
        const txnIds = txns.map((t) => t._id);
        const entries = await LedgerEntryModel.find({ transactionId: { $in: txnIds } })
          .populate('companyAccountId', 'accountCode accountName accountNumber')
          .populate('clientId', 'clientCode clientName')
          .lean();

        const entriesByTxn = new Map<string, any[]>();
        for (const e of entries) {
          const k = e.transactionId.toString();
          const list = entriesByTxn.get(k) ?? [];
          list.push(e);
          entriesByTxn.set(k, list);
        }

        return {
          title: reportType === 'daily-transactions' ? 'Daily Transactions Report' : 'Monthly Transactions Report',
          columns: [
            'Transaction #',
            'Date',
            'Type',
            'Account',
            'Account Number',
            'Client',
            'Reference',
            'Description',
            'Amount (INR)',
            'Status'
          ],
          rows: txns.map((t) => {
            const legs = entriesByTxn.get(t._id.toString()) ?? [];
            const accNames = Array.from(
              new Set(
                legs
                  .filter((l) => l.companyAccountId)
                  .map((l) => `${l.companyAccountId.accountCode} ${l.companyAccountId.accountName}`)
              )
            );
            const accNumbers = Array.from(
              new Set(
                legs
                  .filter((l) => l.companyAccountId?.accountNumber)
                  .map((l) => maskAccountNumber(l.companyAccountId.accountNumber)!)
              )
            );
            const clients = Array.from(
              new Set(
                legs
                  .filter((l) => l.clientId)
                  .map((l) => `${l.clientId.clientCode} ${l.clientId.clientName}`)
              )
            );

            return {
              'Transaction #': t.transactionNumber,
              Date: new Date(t.transactionDate).toISOString().slice(0, 10),
              Type: t.transactionType,
              Account: accNames.length ? accNames.join(' / ') : '—',
              'Account Number': accNumbers.length ? accNumbers.join(' / ') : '—',
              Client: clients.length ? clients.join(' / ') : '—',
              Reference: t.referenceId,
              Description: t.description,
              'Amount (INR)': Number((t.totalDebitMinor / 100).toFixed(2)),
              Status: t.status
            };
          })
        };
      }

      case 'deposits': {
        const q: Record<string, unknown> = {};
        if (dateRange) q.createdAt = dateRange;
        if (filters.clientId) q.clientId = filters.clientId;
        const docs = await DepositModel.find(q)
          .sort({ createdAt: -1 })
          .populate('clientId', 'clientCode clientName')
          .populate('companyAccountId', 'accountCode accountName accountNumber')
          .lean();
        return {
          title: 'Deposits Report',
          columns: ['Deposit Code', 'Date', 'Client', 'Method', 'Reference', 'Account', 'Account Number', 'Amount (INR)', 'Status'],
          rows: docs.map((d: any) => ({
            'Deposit Code': d.depositCode,
            Date: new Date(d.createdAt).toISOString().slice(0, 10),
            Client: d.clientId ? `${d.clientId.clientCode} ${d.clientId.clientName}` : '—',
            Method: d.paymentMethod,
            Reference: d.paymentReference,
            Account: d.companyAccountId ? `${d.companyAccountId.accountCode} ${d.companyAccountId.accountName}` : '—',
            'Account Number': maskAccountNumber(d.companyAccountId?.accountNumber) || '—',
            'Amount (INR)': Number((d.amountMinor / 100).toFixed(2)),
            Status: d.status
          }))
        };
      }

      case 'bookings':
      case 'booking-profitability': {
        const q: Record<string, unknown> = {};
        if (dateRange) q.createdAt = dateRange;
        if (filters.clientId) q.clientId = filters.clientId;
        const docs = await BookingModel.find(q)
          .sort({ createdAt: -1 })
          .populate('clientId', 'clientCode clientName')
          .lean();
        return {
          title: reportType === 'booking-profitability' ? 'Booking Profitability Report' : 'Bookings Report',
          columns: [
            'Booking Code',
            'Date',
            'Type',
            'Client',
            'Remarks',
            'Client Charge (INR)',
            'Supplier Cost (INR)',
            'Profit/Markup (INR)',
            'Booking Status',
            'Payment Status'
          ],
          rows: docs.map((b: any) => ({
            'Booking Code': b.bookingCode,
            Date: new Date(b.createdAt).toISOString().slice(0, 10),
            Type: b.bookingType,
            Client: b.clientId ? `${b.clientId.clientCode} ${b.clientId.clientName}` : '—',
            Remarks: b.remarks || b.serviceDetails?.remarks || '—',
            'Client Charge (INR)': Number((b.clientChargeMinor / 100).toFixed(2)),
            'Supplier Cost (INR)': Number((b.supplierCostMinor / 100).toFixed(2)),
            'Profit/Markup (INR)': Number((b.profitMarkupMinor / 100).toFixed(2)),
            'Booking Status': b.bookingStatus,
            'Payment Status': b.paymentStatus
          }))
        };
      }

      case 'outstanding-receivables': {
        const clients = await ClientModel.find().sort({ clientCode: 1 }).lean();
        const rows = [];
        for (const c of clients) {
          const w = await walletService.getWalletSummary(c._id.toString());
          rows.push({
            'Client Code': c.clientCode,
            'Client Name': c.clientName,
            'Credit Limit (INR)': Number((w.assignedCreditLimitMinor / 100).toFixed(2)),
            'Outstanding Receivable (INR)': Number((w.outstandingReceivableMinor / 100).toFixed(2)),
            'Available Credit (INR)': Number((w.availableCreditMinor / 100).toFixed(2)),
            'Prepaid Balance (INR)': Number((w.prepaidBalanceMinor / 100).toFixed(2)),
            Status: c.status
          });
        }
        return {
          title: 'Outstanding Receivables & Client Balances',
          columns: [
            'Client Code',
            'Client Name',
            'Credit Limit (INR)',
            'Outstanding Receivable (INR)',
            'Available Credit (INR)',
            'Prepaid Balance (INR)',
            'Status'
          ],
          rows
        };
      }

      case 'profit-and-loss': {
        const pnl = await this.getProfitAndLoss(filters.startDate, filters.endDate);
        return {
          title: 'Profit & Loss Statement',
          columns: ['Line Item', 'Amount (INR)'],
          rows: [
            { 'Line Item': 'Booking Service Revenue', 'Amount (INR)': Number((pnl.bookingRevenueMinor / 100).toFixed(2)) },
            { 'Line Item': 'Net Revenue', 'Amount (INR)': Number((pnl.netRevenueMinor / 100).toFixed(2)) },
            { 'Line Item': 'Less: Booking Cost of Sales', 'Amount (INR)': Number((-pnl.bookingCostMinor / 100).toFixed(2)) },
            { 'Line Item': 'Gross Profit', 'Amount (INR)': Number((pnl.grossProfitMinor / 100).toFixed(2)) },
            ...pnl.operatingExpenses.map((e) => ({
              'Line Item': `Operating Expense: ${e.name}`,
              'Amount (INR)': Number((-e.amountMinor / 100).toFixed(2))
            })),
            { 'Line Item': 'Net Profit / (Loss)', 'Amount (INR)': Number((pnl.netProfitMinor / 100).toFixed(2)) }
          ]
        };
      }

      case 'account-statement': {
        const q: Record<string, unknown> = { companyAccountId: { $ne: null } };
        if (filters.companyAccountId) q.companyAccountId = new Types.ObjectId(filters.companyAccountId);
        if (dateRange) q.transactionDate = dateRange;
        const entries = await LedgerEntryModel.find(q)
          .sort({ transactionDate: -1 })
          .limit(1000)
          .populate('companyAccountId', 'accountCode accountName accountNumber')
          .lean();
        return {
          title: 'Company Account Statement',
          columns: ['Entry #', 'Date', 'Account', 'Account Number', 'Reference', 'Description', 'Debit (INR)', 'Credit (INR)'],
          rows: entries.map((e: any) => ({
            'Entry #': e.entryNumber,
            Date: new Date(e.transactionDate).toISOString().slice(0, 10),
            Account: e.companyAccountId ? `${e.companyAccountId.accountCode} ${e.companyAccountId.accountName}` : '—',
            'Account Number': maskAccountNumber(e.companyAccountId?.accountNumber) || '—',
            Reference: e.referenceId,
            Description: e.description,
            'Debit (INR)': Number((e.debitMinor / 100).toFixed(2)),
            'Credit (INR)': Number((e.creditMinor / 100).toFixed(2))
          }))
        };
      }

      case 'client-statement':
      default: {
        const q: Record<string, unknown> = { clientId: { $ne: null } };
        if (filters.clientId) q.clientId = new Types.ObjectId(filters.clientId);
        if (dateRange) q.transactionDate = dateRange;
        const entries = await LedgerEntryModel.find(q)
          .sort({ transactionDate: -1 })
          .limit(1000)
          .populate('clientId', 'clientCode clientName')
          .lean();
        return {
          title: 'Client Financial Statement',
          columns: ['Entry #', 'Date', 'Client', 'COA', 'Reference', 'Description', 'Debit (INR)', 'Credit (INR)'],
          rows: entries.map((e: any) => ({
            'Entry #': e.entryNumber,
            Date: new Date(e.transactionDate).toISOString().slice(0, 10),
            Client: e.clientId ? `${e.clientId.clientCode} ${e.clientId.clientName}` : '—',
            COA: e.coaCode,
            Reference: e.referenceId,
            Description: e.description,
            'Debit (INR)': Number((e.debitMinor / 100).toFixed(2)),
            'Credit (INR)': Number((e.creditMinor / 100).toFixed(2))
          }))
        };
      }
    }
  }
};
