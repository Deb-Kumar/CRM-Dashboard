import { AppError } from '../../utils/AppError.js';
import { generateCode } from '../../utils/idGenerator.js';
import { assertPositiveIntegerMinor } from '../../utils/money.js';
import { runInTransaction } from '../../utils/transaction.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { ClientModel } from '../clients/client.model.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { SystemSettingModel } from '../settings/systemSetting.model.js';
import { ApprovalRequestModel } from './approvalRequest.model.js';

export const approvalService = {
  async requestBalanceAdjustment(
    input: {
      clientId: string;
      targetWallet: 'PREPAID' | 'RECEIVABLE';
      direction: 'CREDIT' | 'DEBIT';
      amountMinor: number;
      reason: string;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.amountMinor, 'amountMinor');
    const client = await ClientModel.findById(input.clientId).lean();
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

    const requestCode = await generateCode('APR', 'approval_request', 6);
    const reqDoc = await ApprovalRequestModel.create({
      requestCode,
      requestType: 'BALANCE_ADJUSTMENT',
      entityType: 'Client',
      entityId: client._id.toString(),
      clientId: client._id,
      amountMinor: input.amountMinor,
      payload: {
        targetWallet: input.targetWallet,
        direction: input.direction,
        amountMinor: input.amountMinor
      },
      reason: input.reason,
      status: 'PENDING',
      makerId: actor.id
    });

    await notificationService.notify({
      recipientRole: 'ADMIN',
      clientId: client._id.toString(),
      type: 'APPROVAL_REQUIRED',
      title: 'Balance Adjustment Request',
      message: `${reqDoc.requestCode} requests ${input.direction} adjustment of INR ${(input.amountMinor / 100).toFixed(2)} for ${client.clientCode}.`,
      entityType: 'ApprovalRequest',
      entityId: reqDoc._id.toString()
    });

    await auditLogService.record({
      userId: actor.id,
      userRole: actor.role,
      action: 'BALANCE_ADJUSTMENT_REQUESTED',
      module: 'APPROVALS',
      entityType: 'ApprovalRequest',
      entityId: reqDoc._id.toString(),
      newState: reqDoc.payload,
      reason: input.reason
    });

    return reqDoc;
  },

  async executeDirectAdminAdjustment(
    input: {
      clientId: string;
      targetWallet: 'PREPAID' | 'RECEIVABLE';
      direction: 'CREDIT' | 'DEBIT';
      amountMinor: number;
      reason: string;
    },
    actor: { id: string; role: string }
  ) {
    assertPositiveIntegerMinor(input.amountMinor, 'amountMinor');
    if (!input.reason || input.reason.trim().length < 3) {
      throw new AppError('Adjustment reason is required', 400, 'REASON_REQUIRED');
    }

    return runInTransaction(async (session) => {
      const client = await ClientModel.findById(input.clientId).session(session);
      if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

      const txn = await this._postAdjustmentLedger(
        client._id.toString(),
        client.clientCode,
        input.targetWallet,
        input.direction,
        input.amountMinor,
        input.reason,
        `direct-adj:${client._id.toString()}:${Date.now()}`,
        actor.id,
        actor.id,
        session
      );

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'MANUAL_BALANCE_ADJUSTMENT',
        module: 'FINANCIALS',
        entityType: 'Client',
        entityId: client._id.toString(),
        newState: {
          targetWallet: input.targetWallet,
          direction: input.direction,
          amountMinor: input.amountMinor,
          txnId: txn._id.toString()
        },
        reason: input.reason,
        session
      });

      return txn;
    });
  },

  async decideApprovalRequest(
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    decisionNote: string | undefined,
    actor: { id: string; role: string }
  ) {
    return runInTransaction(async (session) => {
      const reqDoc = await ApprovalRequestModel.findById(requestId).session(session);
      if (!reqDoc) throw new AppError('Approval request not found', 404, 'NOT_FOUND');
      if (reqDoc.status !== 'PENDING') {
        throw new AppError(
          `Approval request ${reqDoc.requestCode} is already ${reqDoc.status}`,
          400,
          'INVALID_STATUS_TRANSITION'
        );
      }

      const settings = await SystemSettingModel.findOne({ key: 'GLOBAL' }).session(session);
      const requireMakerChecker = settings?.approvalThresholds?.requireMakerChecker ?? true;
      if (requireMakerChecker && reqDoc.makerId.toString() === actor.id) {
        throw new AppError(
          'Maker-checker violation: maker cannot approve or decide their own request',
          403,
          'MAKER_CHECKER_VIOLATION'
        );
      }

      if (decision === 'REJECTED') {
        reqDoc.status = 'REJECTED';
        reqDoc.checkerId = actor.id as any;
        reqDoc.decisionNote = decisionNote || 'Rejected by Admin';
        reqDoc.decidedAt = new Date();
        await reqDoc.save({ session });

        await auditLogService.record({
          userId: actor.id,
          userRole: actor.role,
          action: 'APPROVAL_REQUEST_REJECTED',
          module: 'APPROVALS',
          entityType: 'ApprovalRequest',
          entityId: reqDoc._id.toString(),
          newState: { status: 'REJECTED' },
          reason: decisionNote,
          session
        });

        return { approvalRequest: reqDoc, transaction: null };
      }

      let transaction = null;
      if (reqDoc.requestType === 'BALANCE_ADJUSTMENT') {
        const client = await ClientModel.findById(reqDoc.entityId).session(session);
        if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

        const { targetWallet, direction, amountMinor } = reqDoc.payload as {
          targetWallet: 'PREPAID' | 'RECEIVABLE';
          direction: 'CREDIT' | 'DEBIT';
          amountMinor: number;
        };

        transaction = await this._postAdjustmentLedger(
          client._id.toString(),
          client.clientCode,
          targetWallet,
          direction,
          amountMinor,
          `${reqDoc.reason}${decisionNote ? ` (${decisionNote})` : ''}`,
          `approval-adj:${reqDoc._id.toString()}`,
          reqDoc.makerId.toString(),
          actor.id,
          session
        );
      }

      reqDoc.status = 'APPROVED';
      reqDoc.checkerId = actor.id as any;
      reqDoc.decisionNote = decisionNote || 'Approved by Admin';
      reqDoc.decidedAt = new Date();
      await reqDoc.save({ session });

      await auditLogService.record({
        userId: actor.id,
        userRole: actor.role,
        action: 'APPROVAL_REQUEST_APPROVED',
        module: 'APPROVALS',
        entityType: 'ApprovalRequest',
        entityId: reqDoc._id.toString(),
        newState: { status: 'APPROVED', txnId: transaction?._id?.toString() },
        reason: decisionNote || reqDoc.reason,
        session
      });

      return { approvalRequest: reqDoc, transaction };
    });
  },

  async _postAdjustmentLedger(
    clientId: string,
    clientCode: string,
    targetWallet: 'PREPAID' | 'RECEIVABLE',
    direction: 'CREDIT' | 'DEBIT',
    amountMinor: number,
    reason: string,
    idempotencyKey: string,
    createdBy: string,
    approvedBy: string,
    session: any
  ) {
    const clientCoa =
      targetWallet === 'PREPAID'
        ? COA_CODES.CLIENT_PREPAID_LIABILITY
        : COA_CODES.CLIENT_RECEIVABLES;

    const entries =
      direction === 'CREDIT'
        ? [
            {
              coaCode: COA_CODES.EXCEPTIONAL_ADJUSTMENT,
              debitMinor: amountMinor,
              creditMinor: 0,
              description: `Adjustment offset (${reason})`
            },
            {
              coaCode: clientCoa,
              clientId,
              debitMinor: 0,
              creditMinor: amountMinor,
              description: `Manual credit adjustment for ${clientCode}`
            }
          ]
        : [
            {
              coaCode: clientCoa,
              clientId,
              debitMinor: amountMinor,
              creditMinor: 0,
              description: `Manual debit adjustment for ${clientCode}`
            },
            {
              coaCode: COA_CODES.EXCEPTIONAL_ADJUSTMENT,
              debitMinor: 0,
              creditMinor: amountMinor,
              description: `Adjustment offset (${reason})`
            }
          ];

    return ledgerService.postTransaction(
      {
        idempotencyKey,
        transactionType: 'ADJUSTMENT',
        referenceType: 'BalanceAdjustment',
        referenceId: clientCode,
        description: `Balance adjustment (${targetWallet} ${direction}): ${reason}`,
        createdBy,
        approvedBy,
        entries
      },
      session
    );
  },

  async listApprovalRequests(filters: {
    status?: string;
    requestType?: string;
    page: number;
    limit: number;
    skip: number;
  }) {
    const query: Record<string, unknown> = {};
    if (filters.status) query.status = filters.status;
    if (filters.requestType) query.requestType = filters.requestType;

    const [items, total] = await Promise.all([
      ApprovalRequestModel.find(query)
        .sort({ createdAt: -1 })
        .skip(filters.skip)
        .limit(filters.limit)
        .populate('clientId', 'clientCode clientName')
        .populate('makerId', 'name email role')
        .populate('checkerId', 'name email role')
        .lean(),
      ApprovalRequestModel.countDocuments(query)
    ]);

    return { items, total };
  }
};
