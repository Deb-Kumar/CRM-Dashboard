import type { ClientSession } from 'mongoose';
import { AppError } from '../../utils/AppError.js';
import { ClientModel } from '../clients/client.model.js';
import { ClientWalletModel } from './clientWallet.model.js';
import { ledgerService } from '../ledger/ledger.service.js';

export interface WalletSummary {
  clientId: string;
  currency: string;
  prepaidBalanceMinor: number;
  assignedCreditLimitMinor: number;
  outstandingReceivableMinor: number;
  availableCreditMinor: number;
  reservedAmountMinor: number;
  totalAvailableSpendingPowerMinor: number;
  minBalanceMinor: number;
  allowCreditBooking: boolean;
  totalDepositsMinor: number;
  totalPrepaidUsedMinor: number;
  totalCreditUsedMinor: number;
  lastTransactionAt?: Date;
}

export const walletService = {
  async ensureWallet(clientId: string, session?: ClientSession) {
    let wallet = await ClientWalletModel.findOne({ clientId }).session(session ?? null);
    if (!wallet) {
      const [created] = await ClientWalletModel.create(
        [{ clientId, currency: 'INR' }],
        session ? { session } : undefined
      );
      wallet = created;
    }
    return wallet;
  },

  async getWalletSummary(clientId: string, session?: ClientSession): Promise<WalletSummary> {
    const client = await ClientModel.findById(clientId).session(session ?? null).lean();
    if (!client) {
      throw new AppError('Client not found', 404, 'NOT_FOUND');
    }

    const wallet = await this.ensureWallet(clientId, session);
    const availableCreditMinor = Math.max(
      0,
      client.assignedCreditLimitMinor - wallet.outstandingReceivableMinor
    );
    const grossPower = wallet.prepaidBalanceMinor + availableCreditMinor;
    const totalAvailableSpendingPowerMinor = Math.max(
      0,
      grossPower - wallet.reservedAmountMinor - client.minBalanceMinor
    );

    return {
      clientId: client._id.toString(),
      currency: client.currency || 'INR',
      prepaidBalanceMinor: wallet.prepaidBalanceMinor,
      assignedCreditLimitMinor: client.assignedCreditLimitMinor,
      outstandingReceivableMinor: wallet.outstandingReceivableMinor,
      availableCreditMinor,
      reservedAmountMinor: wallet.reservedAmountMinor,
      totalAvailableSpendingPowerMinor,
      minBalanceMinor: client.minBalanceMinor,
      allowCreditBooking: client.allowCreditBooking,
      totalDepositsMinor: wallet.totalDepositsMinor,
      totalPrepaidUsedMinor: wallet.totalPrepaidUsedMinor,
      totalCreditUsedMinor: wallet.totalCreditUsedMinor,
      lastTransactionAt: wallet.lastTransactionAt
    };
  },

  async reserveSpendingPower(
    clientId: string,
    amountMinor: number,
    session: ClientSession
  ): Promise<WalletSummary> {
    const client = await ClientModel.findById(clientId).session(session);
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');
    if (client.status !== 'ACTIVE') {
      throw new AppError(
        `Client account is ${client.status} and cannot place bookings`,
        403,
        'CLIENT_NOT_ACTIVE'
      );
    }

    const summary = await this.getWalletSummary(clientId, session);
    const effectiveLimit = client.allowCreditBooking
      ? summary.totalAvailableSpendingPowerMinor
      : Math.max(0, summary.prepaidBalanceMinor - summary.reservedAmountMinor - client.minBalanceMinor);

    if (effectiveLimit < amountMinor) {
      throw new AppError(
        `Insufficient spending power: available ${effectiveLimit} paise, required ${amountMinor} paise`,
        400,
        'INSUFFICIENT_SPENDING_POWER'
      );
    }

    await ClientWalletModel.findOneAndUpdate(
      { clientId },
      { $inc: { reservedAmountMinor: amountMinor } },
      { session }
    );

    return this.getWalletSummary(clientId, session);
  },

  async releaseReservation(
    clientId: string,
    amountMinor: number,
    session: ClientSession
  ): Promise<void> {
    if (amountMinor <= 0) return;
    const wallet = await this.ensureWallet(clientId, session);
    const releaseAmt = Math.min(wallet.reservedAmountMinor, amountMinor);
    if (releaseAmt > 0) {
      await ClientWalletModel.findOneAndUpdate(
        { clientId },
        { $inc: { reservedAmountMinor: -releaseAmt } },
        { session }
      );
    }
  },

  async computeFundingSplit(
    clientId: string,
    chargeMinor: number,
    session: ClientSession
  ): Promise<{ prepaidUsedMinor: number; creditUsedMinor: number }> {
    const client = await ClientModel.findById(clientId).session(session);
    if (!client) throw new AppError('Client not found', 404, 'NOT_FOUND');

    const wallet = await this.ensureWallet(clientId, session);
    const usablePrepaid = Math.max(0, wallet.prepaidBalanceMinor);
    const prepaidUsedMinor = Math.min(chargeMinor, usablePrepaid);
    const creditUsedMinor = chargeMinor - prepaidUsedMinor;

    if (creditUsedMinor > 0) {
      if (!client.allowCreditBooking) {
        throw new AppError(
          'Credit bookings are disabled for this client and prepaid balance is insufficient',
          400,
          'CREDIT_NOT_ALLOWED'
        );
      }
      const availableCredit = Math.max(
        0,
        client.assignedCreditLimitMinor - wallet.outstandingReceivableMinor
      );
      if (availableCredit < creditUsedMinor) {
        throw new AppError(
          `Insufficient credit limit: available ${availableCredit} paise, required ${creditUsedMinor} paise`,
          400,
          'CREDIT_LIMIT_EXCEEDED'
        );
      }
    }

    return { prepaidUsedMinor, creditUsedMinor };
  },

  async verifyLedgerConsistency(clientId: string) {
    const wallet = await this.ensureWallet(clientId);
    const recomputed = await ledgerService.recomputeClientWalletFromLedger(clientId);
    return {
      cached: {
        prepaidBalanceMinor: wallet.prepaidBalanceMinor,
        outstandingReceivableMinor: wallet.outstandingReceivableMinor
      },
      recomputed,
      isConsistent:
        wallet.prepaidBalanceMinor === recomputed.prepaidBalanceMinor &&
        wallet.outstandingReceivableMinor === recomputed.outstandingReceivableMinor
    };
  }
};
