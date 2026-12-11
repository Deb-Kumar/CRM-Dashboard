import mongoose, { type ClientSession, Types } from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertNonNegativeIntegerMinor, sumMinor } from '../../utils/money.js';
import { registerPostCommitHook, runInTransaction } from '../../utils/transaction.js';
import { googleSheetsService } from '../google-sheets/googleSheets.service.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { chartOfAccountService } from '../chart-of-accounts/chartOfAccount.service.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { ClientWalletModel } from '../wallets/clientWallet.model.js';
import { LedgerEntryModel } from './ledgerEntry.model.js';
import {
  LedgerTransactionModel,
  type ILedgerTransaction,
  type LedgerTransactionType
} from './ledgerTransaction.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';

export interface PostLedgerEntryLine {
  coaCode: string;
  companyAccountId?: string | Types.ObjectId | null;
  clientId?: string | Types.ObjectId | null;
  debitMinor: number;
  creditMinor: number;
  description?: string;
}

export interface PostTransactionInput {
  idempotencyKey: string;
  transactionDate?: Date;
  transactionType: LedgerTransactionType;
  referenceType: string;
  referenceId: string;
  description: string;
  currency?: string;
  createdBy: string | Types.ObjectId;
  approvedBy?: string | Types.ObjectId;
  entries: PostLedgerEntryLine[];
  allowNegativeCompanyBalance?: boolean;
  onDuplicate?: 'return' | 'throw';
  reversesTransactionId?: Types.ObjectId;
}

export const ledgerService = {
  async postTransaction(
    input: PostTransactionInput,
    session: ClientSession
  ): Promise<ILedgerTransaction> {
    if (!input.idempotencyKey || !input.idempotencyKey.trim()) {
      throw new AppError('idempotencyKey is required for ledger posting', 400, 'IDEMPOTENCY_REQUIRED');
    }

    const existing = await LedgerTransactionModel.findOne({
      idempotencyKey: input.idempotencyKey
    }).session(session);

    if (existing) {
      if (input.onDuplicate === 'throw') {
        throw new AppError('Duplicate financial transaction rejected', 409, 'DUPLICATE_TRANSACTION');
      }
      return existing;
    }

    if (!input.entries || input.entries.length < 2) {
      throw new AppError(
        'Double-entry transaction must contain at least 2 ledger entries',
        400,
        'UNBALANCED_TRANSACTION'
      );
    }

    for (const line of input.entries) {
      assertNonNegativeIntegerMinor(line.debitMinor, 'debitMinor');
      assertNonNegativeIntegerMinor(line.creditMinor, 'creditMinor');
      const hasDebit = line.debitMinor > 0;
      const hasCredit = line.creditMinor > 0;
      if (hasDebit === hasCredit) {
        throw new AppError(
          'Each ledger entry must have strictly either a positive debit or a positive credit',
          400,
          'INVALID_LEDGER_ENTRY'
        );
      }
    }

    const totalDebitMinor = sumMinor(input.entries.map((e) => e.debitMinor));
    const totalCreditMinor = sumMinor(input.entries.map((e) => e.creditMinor));

    if (totalDebitMinor <= 0 || totalDebitMinor !== totalCreditMinor) {
      throw new AppError(
        `Unbalanced transaction: debit (${totalDebitMinor}) !== credit (${totalCreditMinor})`,
        400,
        'UNBALANCED_TRANSACTION'
      );
    }

    await chartOfAccountService.ensureDefaultAccounts(session);

    const year = (input.transactionDate ?? new Date()).getUTCFullYear();
    const transactionNumber = await generateCode(`TXN-${year}`, `txn_${year}`, 6, session);
    const txDate = input.transactionDate ?? new Date();
    const currency = input.currency || 'INR';

    const [transaction] = await LedgerTransactionModel.create(
      [
        {
          transactionNumber,
          idempotencyKey: input.idempotencyKey,
          transactionDate: txDate,
          transactionType: input.transactionType,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          description: input.description,
          currency,
          totalDebitMinor,
          totalCreditMinor,
          status: 'POSTED',
          reversesTransactionId: input.reversesTransactionId,
          createdBy: input.createdBy,
          approvedBy: input.approvedBy
        }
      ],
      { session }
    );

    const entryDocs = [];
    for (const line of input.entries) {
      const coa = await chartOfAccountService.getByCode(line.coaCode, session);
      if (!coa) {
        throw new AppError(`Chart of account ${line.coaCode} not found`, 400, 'COA_NOT_FOUND');
      }

      // Sync company account balance if companyAccountId is referenced
      if (line.companyAccountId) {
        const delta = line.debitMinor - line.creditMinor;
        const filter: Record<string, unknown> = { _id: line.companyAccountId };
        if (input.transactionType !== 'REVERSAL') {
          filter.status = 'ACTIVE';
        }
        if (delta < 0 && !input.allowNegativeCompanyBalance) {
          filter.currentBalanceMinor = { $gte: -delta };
        }
        const updatedAcc = await CompanyAccountModel.findOneAndUpdate(
          filter,
          { $inc: { currentBalanceMinor: delta } },
          { new: true, session }
        );
        if (!updatedAcc) {
          throw new AppError(
            'Company account is inactive or has insufficient funds for this debit/credit movement',
            400,
            'INSUFFICIENT_COMPANY_FUNDS'
          );
        }
      }

      // Sync client wallet sub-ledger caches if clientId is referenced
      if (line.clientId) {
        const walletInc: Record<string, number> = {};
        if (line.coaCode === COA_CODES.CLIENT_PREPAID_LIABILITY) {
          walletInc.prepaidBalanceMinor = line.creditMinor - line.debitMinor;
          if (input.transactionType === 'DEPOSIT' && line.creditMinor > 0) {
            walletInc.totalDepositsMinor = line.creditMinor;
          }
          if (input.transactionType === 'BOOKING_CHARGE' && line.debitMinor > 0) {
            walletInc.totalPrepaidUsedMinor = line.debitMinor;
          }
        } else if (line.coaCode === COA_CODES.CLIENT_RECEIVABLES) {
          walletInc.outstandingReceivableMinor = line.debitMinor - line.creditMinor;
          if (input.transactionType === 'BOOKING_CHARGE' && line.debitMinor > 0) {
            walletInc.totalCreditUsedMinor = line.debitMinor;
          }
        }

        if (Object.keys(walletInc).length > 0) {
          await ClientWalletModel.findOneAndUpdate(
            { clientId: line.clientId },
            {
              $inc: walletInc,
              $set: { lastTransactionAt: txDate }
            },
            { upsert: true, new: true, session }
          );
        }
      }

      const entryNumber = await generateCode('ENT', 'ledger_entry', 7, session);
      entryDocs.push({
        entryNumber,
        transactionId: transaction._id,
        coaAccountId: coa._id,
        coaCode: coa.code,
        companyAccountId: line.companyAccountId ?? null,
        clientId: line.clientId ?? null,
        debitMinor: line.debitMinor,
        creditMinor: line.creditMinor,
        currency,
        transactionDate: txDate,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        description: line.description || input.description,
        createdBy: input.createdBy
      });
    }

    await LedgerEntryModel.insertMany(entryDocs, { session });
    const txnIdStr = transaction._id.toString();
    registerPostCommitHook(session, () => googleSheetsService.syncTransactionById(txnIdStr));
    return transaction;
  },

  async reverseTransaction(
    transactionId: string,
    reason: string,
    userId: string,
    userRole: string
  ) {
    if (!reason || reason.trim().length < 3) {
      throw new AppError('Reversal reason is required', 400, 'REASON_REQUIRED');
    }

    return runInTransaction(async (session) => {
      const original = await LedgerTransactionModel.findById(transactionId).session(session);
      if (!original) {
        throw new AppError('Ledger transaction not found', 404, 'NOT_FOUND');
      }
      if (original.status === 'REVERSED') {
        throw new AppError('Transaction is already reversed', 400, 'ALREADY_REVERSED');
      }
      if (original.transactionType === 'REVERSAL') {
        throw new AppError('A reversal transaction cannot be reversed', 400, 'CANNOT_REVERSE_REVERSAL');
      }

      const origEntries = await LedgerEntryModel.find({ transactionId: original._id }).session(session);
      if (origEntries.length < 2) {
        throw new AppError('Original transaction entries are corrupted', 500, 'CORRUPTED_LEDGER');
      }

      const reversal = await this.postTransaction(
        {
          idempotencyKey: `reversal:${original._id.toString()}`,
          transactionType: 'REVERSAL',
          referenceType: original.referenceType,
          referenceId: original.referenceId,
          description: `REVERSAL of ${original.transactionNumber}: ${reason}`,
          currency: original.currency,
          createdBy: userId,
          approvedBy: userId,
          allowNegativeCompanyBalance: true,
          reversesTransactionId: original._id,
          entries: origEntries.map((e) => ({
            coaCode: e.coaCode,
            companyAccountId: e.companyAccountId,
            clientId: e.clientId,
            debitMinor: e.creditMinor,
            creditMinor: e.debitMinor,
            description: `Reversal: ${e.description}`
          }))
        },
        session
      );

      original.status = 'REVERSED';
      original.reversedByTransactionId = reversal._id;
      await original.save({ session });

      await auditLogService.record({
        userId,
        userRole,
        action: 'LEDGER_REVERSAL',
        module: 'LEDGER',
        entityType: 'LedgerTransaction',
        entityId: original._id.toString(),
        previousState: { status: 'POSTED', transactionNumber: original.transactionNumber },
        newState: { status: 'REVERSED', reversalTransactionNumber: reversal.transactionNumber },
        reason,
        session
      });

      return reversal;
    });
  },

  async recomputeCompanyAccountBalance(companyAccountId: string, session?: ClientSession): Promise<number> {
    const agg = await LedgerEntryModel.aggregate([
      { $match: { companyAccountId: new Types.ObjectId(companyAccountId) } },
      {
        $group: {
          _id: null,
          totalDebit: { $sum: '$debitMinor' },
          totalCredit: { $sum: '$creditMinor' }
        }
      }
    ]).session(session ?? null);

    if (!agg.length) return 0;
    return agg[0].totalDebit - agg[0].totalCredit;
  },

  async recomputeClientWalletFromLedger(clientId: string, session?: ClientSession) {
    const cid = new Types.ObjectId(clientId);
    const agg = await LedgerEntryModel.aggregate([
      { $match: { clientId: cid } },
      {
        $group: {
          _id: '$coaCode',
          totalDebit: { $sum: '$debitMinor' },
          totalCredit: { $sum: '$creditMinor' }
        }
      }
    ]).session(session ?? null);

    let prepaidBalanceMinor = 0;
    let outstandingReceivableMinor = 0;

    for (const row of agg) {
      if (row._id === COA_CODES.CLIENT_PREPAID_LIABILITY) {
        prepaidBalanceMinor = row.totalCredit - row.totalDebit;
      } else if (row._id === COA_CODES.CLIENT_RECEIVABLES) {
        outstandingReceivableMinor = row.totalDebit - row.totalCredit;
      }
    }

    return { prepaidBalanceMinor, outstandingReceivableMinor };
  },

  async listTransactions(filters: {
    clientId?: string;
    companyAccountId?: string;
    transactionType?: string;
    status?: string;
    referenceId?: string;
    startDate?: string;
    endDate?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.transactionType) query.transactionType = filters.transactionType;
    if (filters.status) query.status = filters.status;
    if (filters.referenceId) query.referenceId = { $regex: filters.referenceId, $options: 'i' };

    if (filters.startDate || filters.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (filters.startDate) dateFilter.$gte = new Date(filters.startDate);
      if (filters.endDate) {
        const end = new Date(filters.endDate);
        end.setHours(23, 59, 59, 999);
        dateFilter.$lte = end;
      }
      query.transactionDate = dateFilter;
    }

    if (filters.clientId || filters.companyAccountId) {
      const entryFilter: Record<string, unknown> = {};
      if (filters.clientId && mongoose.isValidObjectId(filters.clientId)) {
        entryFilter.clientId = new Types.ObjectId(filters.clientId);
      }
      if (filters.companyAccountId && mongoose.isValidObjectId(filters.companyAccountId)) {
        entryFilter.companyAccountId = new Types.ObjectId(filters.companyAccountId);
      }
      const matchingTxIds = await LedgerEntryModel.distinct('transactionId', entryFilter);
      query._id = { $in: matchingTxIds };
    }

    const [items, total] = await Promise.all([
      LedgerTransactionModel.find(query)
        .sort({ transactionDate: -1, createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('createdBy', 'name email role')
        .lean(),
      LedgerTransactionModel.countDocuments(query)
    ]);

    const txIds = items.map((t) => t._id);
    const entries = await LedgerEntryModel.find({ transactionId: { $in: txIds } })
      .populate('coaAccountId', 'code name category')
      .populate('companyAccountId', 'accountCode accountName accountType')
      .populate('clientId', 'clientCode clientName')
      .lean();

    const entriesByTx = new Map<string, typeof entries>();
    for (const e of entries) {
      const key = e.transactionId.toString();
      const list = entriesByTx.get(key) ?? [];
      list.push(e);
      entriesByTx.set(key, list);
    }

    const enriched = items.map((tx) => ({
      ...tx,
      entries: entriesByTx.get(tx._id.toString()) ?? []
    }));

    return { items: enriched, total };
  },

  async getTransactionById(transactionId: string, restrictClientId?: string) {
    const tx = await LedgerTransactionModel.findById(transactionId)
      .populate('createdBy', 'name email role')
      .lean();
    if (!tx) throw new AppError('Transaction not found', 404, 'NOT_FOUND');

    const entries = await LedgerEntryModel.find({ transactionId: tx._id })
      .populate('coaAccountId', 'code name category')
      .populate('companyAccountId', 'accountCode accountName accountType')
      .populate('clientId', 'clientCode clientName')
      .lean();

    if (restrictClientId) {
      const belongs = entries.some((e) => e.clientId && e.clientId._id?.toString() === restrictClientId);
      if (!belongs) {
        throw new AppError('Access to this transaction is forbidden', 403, 'FORBIDDEN');
      }
    }

    return { ...tx, entries };
  }
};
