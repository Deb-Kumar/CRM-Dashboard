import bcrypt from 'bcryptjs';
import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertNonNegativeIntegerMinor, assertPositiveIntegerMinor } from '../../utils/money.js';
import { runInTransaction } from '../../utils/transaction.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { LedgerEntryModel } from '../ledger/ledgerEntry.model.js';
import { walletService } from '../wallets/wallet.service.js';
import { UserModel } from '../users/user.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { ClientModel } from './client.model.js';

export const clientService = {
  async createClient(
    input: {
      clientName: string;
      companyName?: string;
      email: string;
      phone: string;
      address?: string;
      assignedCreditLimitMinor: number;
      minBalanceMinor?: number;
      allowCreditBooking?: boolean;
      loginPassword?: string;
    },
    actor: { id: string; role: string }
  ) {
    assertNonNegativeIntegerMinor(input.assignedCreditLimitMinor, 'assignedCreditLimitMinor');

    return runInTransaction(async (session) => {
      const existingEmail = await ClientModel.findOne({
        email: input.email.toLowerCase().trim()
      }).session(session);
      if (existingEmail) {
        throw new AppError('A client with this email already exists', 409, 'DUPLICATE_EMAIL');
      }

      const clientCode = await generateCode('CL', 'client', 4, session);
      const [client] = await ClientModel.create(
        [
          {
            clientCode,
            clientName: input.clientName,
            companyName: input.companyName,
            email: input.email.toLowerCase().trim(),
            phone: input.phone,
            address: input.address,
            assignedCreditLimitMinor: input.assignedCreditLimitMinor,
            minBalanceMinor: input.minBalanceMinor ?? 0,
            allowCreditBooking: input.allowCreditBooking ?? true,
            status: 'ACTIVE',
            createdBy: actor.id
          }
        ],
        { session }
      );

      await walletService.ensureWallet(client._id.toString(), session);

      if (input.loginPassword) {
        const existingUser = await UserModel.findOne({ email: client.email }).session(session);
        if (existingUser) {
          throw new AppError('A user account with this email already exists', 409, 'DUPLICATE_USER');
        }
        const passwordHash = await bcrypt.hash(input.loginPassword, 12);
        await UserModel.create(
          [
            {
              name: client.clientName,
              email: client.email,
              passwordHash,
              role: 'CLIENT',
              permissions: [],
              clientId: client._id,
              status: 'ACTIVE',
              createdBy: actor.id
            }
          ],
          { session }
        );
      }

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'CLIENT_CREATED',
        module: 'CLIENTS',
        entityType: 'Client',
        entityId: client._id.toString(),
        newState: {
          clientCode: client.clientCode,
          clientName: client.clientName,
          assignedCreditLimitMinor: client.assignedCreditLimitMinor
        },
        session
      });

      const wallet = await walletService.getWalletSummary(client._id.toString(), session);
      return { client: client.toObject(), wallet };
    });
  },

  async listClients(filters: {
    search?: string;
    status?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.status) query.status = filters.status;
    if (filters.search) {
      const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (escaped) {
        query.$or = [
          { clientCode: { $regex: escaped, $options: 'i' } },
          { clientName: { $regex: escaped, $options: 'i' } },
          { companyName: { $regex: escaped, $options: 'i' } },
          { email: { $regex: escaped, $options: 'i' } },
          { phone: { $regex: escaped, $options: 'i' } }
        ];
      }
    }

    const [clients, total] = await Promise.all([
      ClientModel.find(query).sort({ createdAt: -1 }).skip(filters.skip).limit(filters.limit).lean(),
      ClientModel.countDocuments(query)
    ]);

    const enriched = await Promise.all(
      clients.map(async (c) => {
        const wallet = await walletService.getWalletSummary(c._id.toString());
        return { ...c, wallet };
      })
    );

    return { items: enriched, total };
  },

  async getClientDetails(clientId: string) {
    const client = await ClientModel.findById(clientId).lean();
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');
    const wallet = await walletService.getWalletSummary(clientId);
    return { client, wallet };
  },

  async updateClient(
    clientId: string,
    updates: {
      clientName?: string;
      companyName?: string;
      phone?: string;
      address?: string;
      status?: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
      minBalanceMinor?: number;
      allowCreditBooking?: boolean;
    },
    actor: { id: string; role: string }
  ) {
    const client = await ClientModel.findById(clientId);
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

    const prevState = {
      clientName: client.clientName,
      companyName: client.companyName,
      status: client.status,
      allowCreditBooking: client.allowCreditBooking
    };

    if (updates.clientName !== undefined) client.clientName = updates.clientName;
    if (updates.companyName !== undefined) client.companyName = updates.companyName;
    if (updates.phone !== undefined) client.phone = updates.phone;
    if (updates.address !== undefined) client.address = updates.address;
    if (updates.status !== undefined) client.status = updates.status;
    if (updates.minBalanceMinor !== undefined) client.minBalanceMinor = updates.minBalanceMinor;
    if (updates.allowCreditBooking !== undefined) {
      client.allowCreditBooking = updates.allowCreditBooking;
    }

    await client.save();

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'CLIENT_UPDATED',
      module: 'CLIENTS',
      entityType: 'Client',
      entityId: client._id.toString(),
      previousState: prevState,
      newState: updates
    });

    const wallet = await walletService.getWalletSummary(clientId);
    return { client: client.toObject(), wallet };
  },

  async updateCreditLimit(
    clientId: string,
    assignedCreditLimitMinor: number,
    reason: string,
    actor: { id: string; role: string }
  ) {
    assertNonNegativeIntegerMinor(assignedCreditLimitMinor, 'assignedCreditLimitMinor');
    if (!reason || reason.trim().length < 3) {
      throw new AppError('Reason is required for credit limit changes', 400, 'REASON_REQUIRED');
    }

    const client = await ClientModel.findById(clientId);
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

    const prevLimit = client.assignedCreditLimitMinor;
    client.assignedCreditLimitMinor = assignedCreditLimitMinor;
    await client.save();

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'CLIENT_CREDIT_LIMIT_UPDATED',
      module: 'CLIENTS',
      entityType: 'Client',
      entityId: client._id.toString(),
      previousState: { assignedCreditLimitMinor: prevLimit },
      newState: { assignedCreditLimitMinor },
      reason
    });

    const wallet = await walletService.getWalletSummary(clientId);
    return { client: client.toObject(), wallet };
  },

  async updateAutoApproveSpend(
    clientId: string,
    autoApproveSpend: boolean,
    reason: string | undefined,
    actor: { id: string; role: string }
  ) {
    const client = await ClientModel.findById(clientId);
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

    const prevValue = Boolean(client.autoApproveSpend);
    client.autoApproveSpend = autoApproveSpend;
    await client.save();

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'CLIENT_AUTO_APPROVE_UPDATED',
      module: 'CLIENTS',
      entityType: 'Client',
      entityId: client._id.toString(),
      previousState: { autoApproveSpend: prevValue },
      newState: { autoApproveSpend },
      reason: reason || `Auto-approve spend ${autoApproveSpend ? 'enabled' : 'disabled'}`
    });

    const wallet = await walletService.getWalletSummary(clientId);
    return { client: client.toObject(), wallet };
  },

  async recordRepayment(
    input: {
      clientId: string;
      companyAccountId: string;
      amountMinor: number;
      paymentReference: string;
      notes?: string;
      idempotencyKey?: string;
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
      if (!companyAcc || companyAcc.status !== 'ACTIVE') {
        throw new AppError('Active company receiving account required', 400, 'INVALID_ACCOUNT');
      }

      const wallet = await walletService.ensureWallet(client._id.toString(), session);
      const receivablePayment = Math.min(input.amountMinor, Math.max(0, wallet.outstandingReceivableMinor));
      const excessToPrepaid = input.amountMinor - receivablePayment;

      const coaCode =
        companyAcc.accountType === 'BANK'
          ? COA_CODES.COMPANY_BANK
          : companyAcc.accountType === 'CASH'
            ? COA_CODES.COMPANY_CASH
            : COA_CODES.COMPANY_OTHER;

      const entries = [
        {
          coaCode,
          companyAccountId: companyAcc._id,
          debitMinor: input.amountMinor,
          creditMinor: 0,
          description: `Client repayment received (${input.paymentReference})`
        }
      ];

      if (receivablePayment > 0) {
        entries.push({
          coaCode: COA_CODES.CLIENT_RECEIVABLES,
          companyAccountId: undefined as any,
          clientId: client._id,
          debitMinor: 0,
          creditMinor: receivablePayment,
          description: `Credit receivable settled for ${client.clientCode}`
        } as any);
      }

      if (excessToPrepaid > 0) {
        entries.push({
          coaCode: COA_CODES.CLIENT_PREPAID_LIABILITY,
          companyAccountId: undefined as any,
          clientId: client._id,
          debitMinor: 0,
          creditMinor: excessToPrepaid,
          description: `Excess repayment credited to prepaid wallet for ${client.clientCode}`
        } as any);
      }

      const txn = await ledgerService.postTransaction(
        {
          idempotencyKey:
            input.idempotencyKey ||
            `repayment:${client._id.toString()}:${input.paymentReference}:${input.amountMinor}`,
          transactionType: 'CLIENT_REPAYMENT',
          referenceType: 'ClientRepayment',
          referenceId: input.paymentReference,
          description: input.notes || `Client repayment from ${client.clientCode}`,
          currency: client.currency,
          createdBy: actor.id,
          approvedBy: actor.id,
          entries
        },
        session
      );

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'CLIENT_REPAYMENT_RECORDED',
        module: 'CLIENTS',
        entityType: 'Client',
        entityId: client._id.toString(),
        newState: {
          amountMinor: input.amountMinor,
          receivablePayment,
          excessToPrepaid,
          transactionNumber: txn.transactionNumber
        },
        reason: input.paymentReference,
        session
      });

      await notificationService.notify({
        clientId: client._id.toString(),
        recipientRole: 'CLIENT',
        type: 'PAYMENT_COMPLETED',
        title: 'Repayment Recorded',
        message: `Payment of INR ${(input.amountMinor / 100).toFixed(2)} has been posted to your account.`,
        entityType: 'LedgerTransaction',
        entityId: txn._id.toString(),
        session
      });

      return txn;
    });
  },

  async getClientStatement(
    clientId: string,
    filters: { startDate?: string; endDate?: string; page: number; limit: number; skip: number }
  ) {
    const client = await ClientModel.findById(clientId).lean();
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

    const query: Record<string, unknown> = { clientId: client._id };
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

    const [entries, total, wallet] = await Promise.all([
      LedgerEntryModel.find(query)
        .sort({ transactionDate: -1, createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('transactionId', 'transactionNumber transactionType status')
        .lean(),
      LedgerEntryModel.countDocuments(query),
      walletService.getWalletSummary(clientId)
    ]);

    return { client, wallet, entries, total };
  }
};
