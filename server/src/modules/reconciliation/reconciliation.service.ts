import { Types } from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { LedgerEntryModel } from '../ledger/ledgerEntry.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import {
  ReconciliationRecordModel,
  type ReconciliationItem
} from './reconciliationRecord.model.js';

export interface BankStatementLineInput {
  statementDate: string;
  statementRef?: string;
  description: string;
  statementAmountMinor: number;
  direction: 'CREDIT' | 'DEBIT';
}

export const reconciliationService = {
  async runReconciliation(
    input: {
      companyAccountId: string;
      periodStart: string;
      periodEnd: string;
      statementOpeningMinor: number;
      statementClosingMinor: number;
      statementLines: BankStatementLineInput[];
    },
    actor: { id: string; role: string }
  ) {
    const account = await CompanyAccountModel.findById(input.companyAccountId).lean();
    if (!account) throw new AppError('Company account not found', 404, 'NOT_FOUND');

    const start = new Date(input.periodStart);
    const end = new Date(input.periodEnd);
    end.setHours(23, 59, 59, 999);

    if (start > end) {
      throw new AppError('periodStart must be before periodEnd', 400, 'INVALID_PERIOD');
    }

    // Compute system closing balance up to periodEnd from ledger_entries
    const closingAgg = await LedgerEntryModel.aggregate([
      {
        $match: {
          companyAccountId: new Types.ObjectId(input.companyAccountId),
          transactionDate: { $lte: end }
        }
      },
      {
        $group: {
          _id: null,
          totalDebit: { $sum: '$debitMinor' },
          totalCredit: { $sum: '$creditMinor' }
        }
      }
    ]);
    const systemClosingMinor = closingAgg.length
      ? closingAgg[0].totalDebit - closingAgg[0].totalCredit
      : 0;

    // Fetch period ledger entries for this company account
    // Note: in CompanyAccount (ASSET), debitMinor = cash in (bank CREDIT), creditMinor = cash out (bank DEBIT)
    const periodEntries = await LedgerEntryModel.find({
      companyAccountId: account._id,
      transactionDate: { $gte: start, $lte: end }
    })
      .sort({ transactionDate: 1 })
      .lean();

    const usedEntryIds = new Set<string>();
    const items: ReconciliationItem[] = [];
    let matchedCount = 0;
    let unmatchedBankCount = 0;
    let unmatchedLedgerCount = 0;
    let differenceCount = 0;

    for (const line of input.statementLines) {
      // Bank CREDIT corresponds to Asset Debit; Bank DEBIT corresponds to Asset Credit
      const matchEntry = periodEntries.find((e) => {
        if (usedEntryIds.has(e._id.toString())) return false;
        const ledgerAmount = line.direction === 'CREDIT' ? e.debitMinor : e.creditMinor;
        if (ledgerAmount !== line.statementAmountMinor) return false;
        if (line.statementRef && e.referenceId && e.referenceId === line.statementRef) {
          return true;
        }
        return true;
      });

      if (matchEntry) {
        usedEntryIds.add(matchEntry._id.toString());
        matchedCount++;
        items.push({
          statementDate: new Date(line.statementDate),
          statementRef: line.statementRef,
          description: line.description,
          statementAmountMinor: line.statementAmountMinor,
          ledgerAmountMinor:
            line.direction === 'CREDIT' ? matchEntry.debitMinor : matchEntry.creditMinor,
          direction: line.direction,
          matchStatus: 'MATCHED',
          matchedLedgerEntryId: matchEntry._id
        });
      } else {
        // Check if reference matches with different amount
        const refEntry = line.statementRef
          ? periodEntries.find(
              (e) => !usedEntryIds.has(e._id.toString()) && e.referenceId === line.statementRef
            )
          : undefined;

        if (refEntry) {
          usedEntryIds.add(refEntry._id.toString());
          differenceCount++;
          items.push({
            statementDate: new Date(line.statementDate),
            statementRef: line.statementRef,
            description: line.description,
            statementAmountMinor: line.statementAmountMinor,
            ledgerAmountMinor:
              line.direction === 'CREDIT' ? refEntry.debitMinor : refEntry.creditMinor,
            direction: line.direction,
            matchStatus: 'DIFFERENCE',
            matchedLedgerEntryId: refEntry._id,
            notes: 'Reference matched but amount differs'
          });
        } else {
          unmatchedBankCount++;
          items.push({
            statementDate: new Date(line.statementDate),
            statementRef: line.statementRef,
            description: line.description,
            statementAmountMinor: line.statementAmountMinor,
            direction: line.direction,
            matchStatus: 'UNMATCHED_BANK',
            notes: 'Present on bank statement, missing in system ledger'
          });
        }
      }
    }

    // Remaining unmatched system ledger entries
    for (const e of periodEntries) {
      if (usedEntryIds.has(e._id.toString())) continue;
      unmatchedLedgerCount++;
      const isInflow = e.debitMinor > 0;
      items.push({
        statementDate: e.transactionDate,
        statementRef: e.referenceId,
        description: e.description,
        statementAmountMinor: 0,
        ledgerAmountMinor: isInflow ? e.debitMinor : e.creditMinor,
        direction: isInflow ? 'CREDIT' : 'DEBIT',
        matchStatus: 'UNMATCHED_LEDGER',
        matchedLedgerEntryId: e._id,
        notes: 'Present in system ledger, missing on bank statement'
      });
    }

    const differenceMinor = input.statementClosingMinor - systemClosingMinor;
    const isClean =
      differenceMinor === 0 &&
      unmatchedBankCount === 0 &&
      unmatchedLedgerCount === 0 &&
      differenceCount === 0;

    const reconciliationCode = await generateCode('REC', 'reconciliation', 6);
    const record = await ReconciliationRecordModel.create({
      reconciliationCode,
      companyAccountId: account._id,
      periodStart: start,
      periodEnd: end,
      statementOpeningMinor: input.statementOpeningMinor,
      statementClosingMinor: input.statementClosingMinor,
      systemClosingMinor,
      differenceMinor,
      status: isClean ? 'RECONCILED' : 'DISCREPANCY',
      summary: {
        matchedCount,
        unmatchedBankCount,
        unmatchedLedgerCount,
        differenceCount
      },
      items,
      createdBy: actor.id,
      ...(isClean ? { completedBy: actor.id, completedAt: new Date() } : {})
    });

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'BANK_RECONCILIATION_RUN',
      module: 'RECONCILIATION',
      entityType: 'ReconciliationRecord',
      entityId: record._id.toString(),
      newState: {
        reconciliationCode: record.reconciliationCode,
        status: record.status,
        differenceMinor
      }
    });

    return record;
  },

  async listReconciliations(filters: {
    companyAccountId?: string;
    status?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.companyAccountId) query.companyAccountId = filters.companyAccountId;
    if (filters.status) query.status = filters.status;

    const [items, total] = await Promise.all([
      ReconciliationRecordModel.find(query)
        .sort({ createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('companyAccountId', 'accountCode accountName accountType')
        .populate('createdBy', 'name email')
        .lean(),
      ReconciliationRecordModel.countDocuments(query)
    ]);
    return { items, total };
  },

  async getById(id: string) {
    const rec = await ReconciliationRecordModel.findById(id)
      .populate('companyAccountId', 'accountCode accountName accountType')
      .populate('createdBy', 'name email')
      .lean();
    if (!rec) throw new AppError('Reconciliation record not found', 404, 'NOT_FOUND');
    return rec;
  }
};
