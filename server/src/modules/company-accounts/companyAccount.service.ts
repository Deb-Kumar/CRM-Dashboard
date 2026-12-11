import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertNonNegativeIntegerMinor, assertPositiveIntegerMinor } from '../../utils/money.js';
import { runInTransaction } from '../../utils/transaction.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { chartOfAccountService } from '../chart-of-accounts/chartOfAccount.service.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { LedgerEntryModel } from '../ledger/ledgerEntry.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import {
  CompanyAccountModel,
  type CompanyAccountType,
  type ICompanyAccount
} from './companyAccount.model.js';

function getCoaCodeForAccountType(type: CompanyAccountType): string {
  if (type === 'BANK') return COA_CODES.COMPANY_BANK;
  if (type === 'CASH') return COA_CODES.COMPANY_CASH;
  return COA_CODES.COMPANY_OTHER;
}

export function maskAccountNumber(accountNumber?: string | null): string | undefined {
  if (!accountNumber) return undefined;
  const trimmed = accountNumber.trim();
  if (trimmed.length <= 4) return '****';
  return `${'*'.repeat(trimmed.length - 4)}${trimmed.slice(-4)}`;
}

export function formatCompanyAccount(acc: ICompanyAccount | Record<string, any>, revealNumber = false) {
  const obj = typeof acc.toObject === 'function' ? acc.toObject() : { ...acc };
  return {
    ...obj,
    accountNumberMasked: maskAccountNumber(obj.accountNumber),
    accountNumber: revealNumber ? obj.accountNumber : maskAccountNumber(obj.accountNumber)
  };
}

export const companyAccountService = {
  async createAccount(
    input: {
      accountName: string;
      accountType: CompanyAccountType;
      bankName?: string;
      accountNumber?: string;
      openingBalanceMinor: number;
      currency?: string;
    },
    actor: { id: string; role: string }
  ) {
    assertNonNegativeIntegerMinor(input.openingBalanceMinor, 'openingBalanceMinor');

    return runInTransaction(async (session) => {
      await chartOfAccountService.ensureDefaultAccounts(session);
      const coaCode = getCoaCodeForAccountType(input.accountType);
      const coa = await chartOfAccountService.getByCode(coaCode, session);
      if (!coa) throw new AppError('Chart of account missing', 500, 'COA_MISSING');

      const accountCode = await generateCode('ACC', 'company_account', 4, session);

      const [account] = await CompanyAccountModel.create(
        [
          {
            accountCode,
            accountName: input.accountName,
            accountType: input.accountType,
            bankName: input.bankName,
            accountNumber: input.accountNumber,
            currency: input.currency || 'INR',
            openingBalanceMinor: input.openingBalanceMinor,
            currentBalanceMinor: 0, // Derived strictly by ledger posting below
            coaAccountId: coa._id,
            status: 'ACTIVE',
            createdBy: actor.id
          }
        ],
        { session }
      );

      if (input.openingBalanceMinor > 0) {
        await ledgerService.postTransaction(
          {
            idempotencyKey: `opening-balance:${account._id.toString()}`,
            transactionType: 'OPENING_BALANCE',
            referenceType: 'CompanyAccount',
            referenceId: account._id.toString(),
            description: `Opening balance for ${account.accountCode} (${account.accountName})`,
            currency: account.currency,
            createdBy: actor.id,
            approvedBy: actor.id,
            entries: [
              {
                coaCode,
                companyAccountId: account._id,
                debitMinor: input.openingBalanceMinor,
                creditMinor: 0,
                description: `Opening balance debit for ${account.accountName}`
              },
              {
                coaCode: COA_CODES.OPENING_BALANCE_EQUITY,
                debitMinor: 0,
                creditMinor: input.openingBalanceMinor,
                description: `Opening balance equity offset for ${account.accountName}`
              }
            ]
          },
          session
        );
      }

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'COMPANY_ACCOUNT_CREATED',
        module: 'COMPANY_ACCOUNTS',
        entityType: 'CompanyAccount',
        entityId: account._id.toString(),
        newState: {
          accountCode: account.accountCode,
          accountName: account.accountName,
          accountType: account.accountType,
          openingBalanceMinor: account.openingBalanceMinor
        },
        session
      });

      const refreshed = await CompanyAccountModel.findById(account._id).session(session);
      return formatCompanyAccount(refreshed!, true);
    });
  },

  async listAccounts(filters: { accountType?: string; status?: string }, revealNumber = false) {
    const query: Record<string, unknown> = {};
    if (filters.accountType) query.accountType = filters.accountType;
    if (filters.status) query.status = filters.status;
    const docs = await CompanyAccountModel.find(query).sort({ createdAt: -1 }).lean();
    return docs.map((d) => formatCompanyAccount(d, revealNumber));
  },

  async getAccountById(id: string, revealNumber = false) {
    const acc = await CompanyAccountModel.findById(id).lean();
    if (!acc) throw new AppError('Company account not found', 404, 'NOT_FOUND');
    return formatCompanyAccount(acc, revealNumber);
  },

  async updateAccount(
    id: string,
    updates: {
      accountName?: string;
      accountType?: CompanyAccountType;
      bankName?: string;
      accountNumber?: string;
      status?: 'ACTIVE' | 'INACTIVE';
    },
    actor: { id: string; role: string }
  ) {
    const acc = await CompanyAccountModel.findById(id);
    if (!acc) throw new AppError('Company account not found', 404, 'NOT_FOUND');

    const prevState = {
      accountName: acc.accountName,
      accountType: acc.accountType,
      bankName: acc.bankName,
      status: acc.status
    };

    if (updates.accountName !== undefined) acc.accountName = updates.accountName;
    if (updates.bankName !== undefined) acc.bankName = updates.bankName;
    if (updates.accountNumber !== undefined) acc.accountNumber = updates.accountNumber;
    if (updates.status !== undefined) acc.status = updates.status;
    if (updates.accountType !== undefined && updates.accountType !== acc.accountType) {
      const coaCode = getCoaCodeForAccountType(updates.accountType);
      const coa = await chartOfAccountService.getByCode(coaCode);
      if (coa) {
        acc.accountType = updates.accountType;
        acc.coaAccountId = coa._id;
      }
    }

    await acc.save();

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'COMPANY_ACCOUNT_UPDATED',
      module: 'COMPANY_ACCOUNTS',
      entityType: 'CompanyAccount',
      entityId: acc._id.toString(),
      previousState: prevState,
      newState: {
        accountName: acc.accountName,
        accountType: acc.accountType,
        bankName: acc.bankName,
        status: acc.status
      }
    });

    return formatCompanyAccount(acc, true);
  },

  async transferFunds(
    input: {
      sourceAccountId: string;
      destinationAccountId: string;
      amountMinor: number;
      description: string;
      idempotencyKey?: string;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.amountMinor, 'amountMinor');
    if (input.sourceAccountId === input.destinationAccountId) {
      throw new AppError(
        'Source and destination accounts must be different',
        400,
        'SAME_ACCOUNT_TRANSFER'
      );
    }

    return runInTransaction(async (session) => {
      const [src, dst] = await Promise.all([
        CompanyAccountModel.findById(input.sourceAccountId).session(session),
        CompanyAccountModel.findById(input.destinationAccountId).session(session)
      ]);

      if (!src || !dst) {
        throw new AppError('Source or destination account not found', 404, 'NOT_FOUND');
      }
      if (src.status !== 'ACTIVE' || dst.status !== 'ACTIVE') {
        throw new AppError('Both accounts must be ACTIVE for transfer', 400, 'ACCOUNT_INACTIVE');
      }
      if (src.currentBalanceMinor < input.amountMinor) {
        throw new AppError(
          `Insufficient balance in ${src.accountName}`,
          400,
          'INSUFFICIENT_COMPANY_FUNDS'
        );
      }

      const transferKey =
        input.idempotencyKey ||
        `transfer:${src._id.toString()}:${dst._id.toString()}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

      const srcCoa = getCoaCodeForAccountType(src.accountType);
      const dstCoa = getCoaCodeForAccountType(dst.accountType);

      const txn = await ledgerService.postTransaction(
        {
          idempotencyKey: transferKey,
          transactionType: 'ACCOUNT_TRANSFER',
          referenceType: 'CompanyAccountTransfer',
          referenceId: `${src.accountCode}->${dst.accountCode}`,
          description: input.description,
          currency: src.currency,
          createdBy: actor.id,
          approvedBy: actor.id,
          entries: [
            {
              coaCode: dstCoa,
              companyAccountId: dst._id,
              debitMinor: input.amountMinor,
              creditMinor: 0,
              description: `Transfer in from ${src.accountCode}`
            },
            {
              coaCode: srcCoa,
              companyAccountId: src._id,
              debitMinor: 0,
              creditMinor: input.amountMinor,
              description: `Transfer out to ${dst.accountCode}`
            }
          ]
        },
        session
      );

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'ACCOUNT_TRANSFER',
        module: 'COMPANY_ACCOUNTS',
        entityType: 'LedgerTransaction',
        entityId: txn._id.toString(),
        newState: {
          sourceAccount: src.accountCode,
          destinationAccount: dst.accountCode,
          amountMinor: input.amountMinor,
          transactionNumber: txn.transactionNumber
        },
        reason: input.description,
        session
      });

      return txn;
    });
  },

  async addBalance(
    accountId: string,
    input: {
      amountMinor: number;
      description: string;
      reference?: string;
      idempotencyKey?: string;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.amountMinor, 'amountMinor');

    return runInTransaction(async (session) => {
      const account = await CompanyAccountModel.findById(accountId).session(session);
      if (!account) throw new AppError('Company account not found', 404, 'NOT_FOUND');
      if (account.status !== 'ACTIVE') {
        throw new AppError('Cannot add balance to an inactive account', 400, 'ACCOUNT_INACTIVE');
      }

      await chartOfAccountService.ensureDefaultAccounts(session);
      const coaCode = getCoaCodeForAccountType(account.accountType);
      const prevBalance = account.currentBalanceMinor;

      const refSuffix = input.reference ? ` (Ref: ${input.reference})` : '';
      const txn = await ledgerService.postTransaction(
        {
          idempotencyKey:
            input.idempotencyKey ||
            `add-balance:${account._id.toString()}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
          transactionType: 'ADJUSTMENT',
          referenceType: 'CompanyAccount',
          referenceId: account._id.toString(),
          description: `${input.description}${refSuffix}`,
          currency: account.currency,
          createdBy: actor.id,
          approvedBy: actor.id,
          entries: [
            {
              coaCode,
              companyAccountId: account._id,
              debitMinor: input.amountMinor,
              creditMinor: 0,
              description: `Balance addition to ${account.accountCode} (${account.accountName})${refSuffix}`
            },
            {
              coaCode: COA_CODES.OPENING_BALANCE_EQUITY,
              debitMinor: 0,
              creditMinor: input.amountMinor,
              description: `Capital / fund injection offset for ${account.accountCode}`
            }
          ]
        },
        session
      );

      const refreshed = await CompanyAccountModel.findById(account._id).session(session);

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'COMPANY_ACCOUNT_BALANCE_ADDED',
        module: 'COMPANY_ACCOUNTS',
        entityType: 'CompanyAccount',
        entityId: account._id.toString(),
        previousState: { currentBalanceMinor: prevBalance },
        newState: {
          currentBalanceMinor: refreshed?.currentBalanceMinor ?? prevBalance + input.amountMinor,
          addedMinor: input.amountMinor,
          transactionNumber: txn.transactionNumber,
          reference: input.reference
        },
        reason: input.description,
        session
      });

      return {
        transaction: txn,
        account: formatCompanyAccount(refreshed!, true)
      };
    });
  },

  async getAccountStatement(
    accountId: string,
    filters: { startDate?: string; endDate?: string; page: number; limit: number; skip: number }
  ) {
    const account = await CompanyAccountModel.findById(accountId).lean();
    if (!account) throw new AppError('Company account not found', 404, 'NOT_FOUND');

    const query: Record<string, unknown> = { companyAccountId: account._id };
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

    const [entries, total] = await Promise.all([
      LedgerEntryModel.find(query)
        .sort({ transactionDate: -1, createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('transactionId', 'transactionNumber transactionType status')
        .lean(),
      LedgerEntryModel.countDocuments(query)
    ]);

    return {
      account: formatCompanyAccount(account, false),
      entries,
      total
    };
  }
};
