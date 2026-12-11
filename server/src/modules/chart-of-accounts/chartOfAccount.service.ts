import type { ClientSession } from 'mongoose';
import {
  ChartOfAccountModel,
  COA_CODES,
  type CoaCategory,
  type NormalBalance
} from './chartOfAccount.model.js';

interface DefaultCoaSeed {
  code: string;
  name: string;
  category: CoaCategory;
  normalBalance: NormalBalance;
  description: string;
}

const DEFAULT_COA_ACCOUNTS: DefaultCoaSeed[] = [
  {
    code: COA_CODES.COMPANY_BANK,
    name: 'Company Bank Accounts',
    category: 'ASSET',
    normalBalance: 'DEBIT',
    description: 'Control account for company bank balances'
  },
  {
    code: COA_CODES.COMPANY_CASH,
    name: 'Company Cash Accounts',
    category: 'ASSET',
    normalBalance: 'DEBIT',
    description: 'Control account for company cash-in-hand balances'
  },
  {
    code: COA_CODES.COMPANY_OTHER,
    name: 'Other Financial Accounts',
    category: 'ASSET',
    normalBalance: 'DEBIT',
    description: 'Control account for other company financial instruments'
  },
  {
    code: COA_CODES.CLIENT_RECEIVABLES,
    name: 'Client Receivables',
    category: 'ASSET',
    normalBalance: 'DEBIT',
    description: 'Amounts owed by clients for credit-funded bookings'
  },
  {
    code: COA_CODES.CLIENT_PREPAID_LIABILITY,
    name: 'Client Prepaid Liability',
    category: 'LIABILITY',
    normalBalance: 'CREDIT',
    description: 'Unconsumed client prepaid deposits'
  },
  {
    code: COA_CODES.SUPPLIER_PAYABLES,
    name: 'Supplier Payables',
    category: 'LIABILITY',
    normalBalance: 'CREDIT',
    description: 'Accrued booking supplier costs awaiting payout'
  },
  {
    code: COA_CODES.OPENING_BALANCE_EQUITY,
    name: 'Opening Balance Equity',
    category: 'EQUITY',
    normalBalance: 'CREDIT',
    description: 'Equity offset for initial account opening balances'
  },
  {
    code: COA_CODES.BOOKING_REVENUE,
    name: 'Booking Service Revenue',
    category: 'REVENUE',
    normalBalance: 'CREDIT',
    description: 'Gross client revenue recognized from confirmed bookings'
  },
  {
    code: COA_CODES.BOOKING_COST_OF_SALES,
    name: 'Booking Cost of Sales',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Direct supplier cost incurred on bookings'
  },
  {
    code: COA_CODES.EXPENSE_OFFICE,
    name: 'Office Expenses',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Company office overhead expenses'
  },
  {
    code: COA_CODES.EXPENSE_EMPLOYEE,
    name: 'Employee Expenses',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Payroll and employee-related expenses'
  },
  {
    code: COA_CODES.EXPENSE_TRAVEL,
    name: 'Travel Expenses',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Corporate travel expenses'
  },
  {
    code: COA_CODES.EXPENSE_BANK_CHARGES,
    name: 'Bank Charges',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Banking fees and transfer charges'
  },
  {
    code: COA_CODES.EXPENSE_OPERATIONAL,
    name: 'Operational Expenses',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Day-to-day operational expenses'
  },
  {
    code: COA_CODES.EXPENSE_OTHER,
    name: 'Other Expenses',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Miscellaneous company expenses'
  },
  {
    code: COA_CODES.EXCEPTIONAL_ADJUSTMENT,
    name: 'Exceptional Adjustments',
    category: 'EXPENSE',
    normalBalance: 'DEBIT',
    description: 'Authorized exceptional financial adjustments'
  }
];

export const chartOfAccountService = {
  async ensureDefaultAccounts(session?: ClientSession) {
    const existing = await ChartOfAccountModel.find({}, { code: 1 }).session(session ?? null).lean();
    const existingCodes = new Set(existing.map((e) => e.code));
    const missing = DEFAULT_COA_ACCOUNTS.filter((a) => !existingCodes.has(a.code));
    if (missing.length > 0) {
      await ChartOfAccountModel.insertMany(
        missing.map((m) => ({ ...m, isSystem: true, isActive: true })),
        session ? { session } : {}
      );
    }
    return ChartOfAccountModel.find({ isActive: true }).sort({ code: 1 }).session(session ?? null);
  },

  async getByCode(code: string, session?: ClientSession) {
    let doc = await ChartOfAccountModel.findOne({ code }).session(session ?? null);
    if (!doc) {
      await this.ensureDefaultAccounts(session);
      doc = await ChartOfAccountModel.findOne({ code }).session(session ?? null);
    }
    return doc;
  },

  async listAll() {
    await this.ensureDefaultAccounts();
    return ChartOfAccountModel.find().sort({ code: 1 }).lean();
  }
};
