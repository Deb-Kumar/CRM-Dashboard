import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertPositiveIntegerMinor } from '../../utils/money.js';
import { runInTransaction } from '../../utils/transaction.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { ClientModel } from '../clients/client.model.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { walletService } from '../wallets/wallet.service.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { DepositModel, type PaymentMethod } from './deposit.model.js';

export const depositService = {
  async recordDeposit(
    input: {
      clientId: string;
      companyAccountId: string;
      amountMinor: number;
      paymentMethod: PaymentMethod;
      paymentReference: string;
      notes?: string;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.amountMinor, 'amountMinor');

    return runInTransaction(async (session) => {
      const [client, companyAcc] = await Promise.all([
        ClientModel.findById(input.clientId).session(session),
        CompanyAccountModel.findById(input.companyAccountId).session(session)
      ]);
      if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');
      if (client.status !== 'ACTIVE') {
        throw new AppError('Client account is not active', 403, 'CLIENT_NOT_ACTIVE');
      }
      if (!companyAcc || companyAcc.status !== 'ACTIVE') {
        throw new AppError('Active receiving company account is required', 400, 'INVALID_ACCOUNT');
      }

      const depositCode = await generateCode('DEP', 'deposit', 6, session);
      const now = new Date();
      const [deposit] = await DepositModel.create(
        [
          {
            depositCode,
            clientId: client._id,
            amountMinor: input.amountMinor,
            currency: client.currency || 'INR',
            paymentMethod: input.paymentMethod,
            paymentReference: input.paymentReference,
            companyAccountId: companyAcc._id,
            status: 'APPROVED',
            notes: input.notes,
            verifiedBy: actor.id,
            approvedBy: actor.id,
            approvedAt: now,
            statusHistory: [
              {
                status: 'APPROVED',
                changedBy: actor.id,
                changedAt: now,
                note: input.notes || 'Deposit recorded and credited to client prepaid wallet'
              }
            ],
            createdBy: actor.id
          }
        ],
        { session }
      );

      const wallet = await walletService.ensureWallet(client._id.toString(), session);
      const receivableSettledMinor = Math.min(
        deposit.amountMinor,
        Math.max(0, wallet.outstandingReceivableMinor)
      );
      const prepaidCreditedMinor = deposit.amountMinor - receivableSettledMinor;

      const coaCode =
        companyAcc.accountType === 'BANK'
          ? COA_CODES.COMPANY_BANK
          : companyAcc.accountType === 'CASH'
            ? COA_CODES.COMPANY_CASH
            : COA_CODES.COMPANY_OTHER;

      const entries: Array<{
        coaCode: string;
        companyAccountId?: any;
        clientId?: any;
        debitMinor: number;
        creditMinor: number;
        description: string;
      }> = [
        {
          coaCode,
          companyAccountId: companyAcc._id,
          debitMinor: deposit.amountMinor,
          creditMinor: 0,
          description: `Deposit received into ${companyAcc.accountName}`
        }
      ];

      if (receivableSettledMinor > 0) {
        entries.push({
          coaCode: COA_CODES.CLIENT_RECEIVABLES,
          clientId: client._id,
          debitMinor: 0,
          creditMinor: receivableSettledMinor,
          description: `Settled outstanding receivable for ${client.clientCode}`
        });
      }

      if (prepaidCreditedMinor > 0) {
        entries.push({
          coaCode: COA_CODES.CLIENT_PREPAID_LIABILITY,
          clientId: client._id,
          debitMinor: 0,
          creditMinor: prepaidCreditedMinor,
          description: `Client prepaid credited for ${client.clientCode}`
        });
      }

      const txn = await ledgerService.postTransaction(
        {
          idempotencyKey: `deposit-record:${deposit._id.toString()}`,
          transactionType: 'DEPOSIT',
          referenceType: 'Deposit',
          referenceId: deposit.depositCode,
          description: `Deposit ${deposit.depositCode} from ${client.clientCode} (Ref: ${input.paymentReference})`,
          currency: deposit.currency,
          createdBy: actor.id,
          approvedBy: actor.id,
          entries
        },
        session
      );

      deposit.ledgerTransactionId = txn._id;
      await deposit.save({ session });

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'DEPOSIT_RECORDED',
        module: 'DEPOSITS',
        entityType: 'Deposit',
        entityId: deposit._id.toString(),
        newState: {
          depositCode: deposit.depositCode,
          amountMinor: deposit.amountMinor,
          receivableSettledMinor,
          prepaidCreditedMinor,
          companyAccountId: companyAcc._id.toString(),
          ledgerTransactionId: txn._id.toString()
        },
        reason: input.notes,
        session
      });

      const notifParts: string[] = [];
      if (receivableSettledMinor > 0) {
        notifParts.push(`INR ${(receivableSettledMinor / 100).toFixed(2)} settled towards outstanding receivable`);
      }
      if (prepaidCreditedMinor > 0) {
        notifParts.push(`INR ${(prepaidCreditedMinor / 100).toFixed(2)} credited to prepaid wallet`);
      }

      await notificationService.notify({
        clientId: client._id.toString(),
        recipientRole: 'CLIENT',
        type: 'DEPOSIT_APPROVED',
        title: 'Deposit Credited',
        message: `Deposit ${deposit.depositCode} of INR ${(deposit.amountMinor / 100).toFixed(2)} recorded (${notifParts.join(', ')}).`,
        entityType: 'Deposit',
        entityId: deposit._id.toString(),
        session
      });

      return {
        deposit,
        transaction: txn,
        breakdown: { receivableSettledMinor, prepaidCreditedMinor }
      };
    });
  },

  async listDeposits(filters: {
    clientId?: string;
    status?: string;
    companyAccountId?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.clientId) query.clientId = filters.clientId;
    if (filters.status) query.status = filters.status;
    if (filters.companyAccountId) query.companyAccountId = filters.companyAccountId;

    const [items, total] = await Promise.all([
      DepositModel.find(query)
        .sort({ createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('clientId', 'clientCode clientName companyName')
        .populate('companyAccountId', 'accountCode accountName accountType')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .lean(),
      DepositModel.countDocuments(query)
    ]);

    return { items, total };
  }
};
