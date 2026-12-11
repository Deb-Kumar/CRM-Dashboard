import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { ALL_ACCOUNTS_PERMISSIONS } from '../config/constants.js';
import { UserModel } from '../modules/users/user.model.js';
import { LedgerEntryModel } from '../modules/ledger/ledgerEntry.model.js';
import { LedgerTransactionModel } from '../modules/ledger/ledgerTransaction.model.js';
import { ledgerService } from '../modules/ledger/ledger.service.js';
import { walletService } from '../modules/wallets/wallet.service.js';
import { COA_CODES } from '../modules/chart-of-accounts/chartOfAccount.model.js';
import { runInTransaction } from '../utils/transaction.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './helpers/testDb.js';

const app = createApp();

async function createAndLogin(role: 'ADMIN' | 'ACCOUNTS' | 'CLIENT', email: string, clientId?: string) {
  const passwordHash = await bcrypt.hash('Pass@1234', 10);
  const user = await UserModel.create({
    name: `${role} User`,
    email,
    passwordHash,
    role,
    permissions: role === 'ACCOUNTS' ? ALL_ACCOUNTS_PERMISSIONS : [],
    clientId: clientId ?? null,
    status: 'ACTIVE'
  });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Pass@1234' });
  return { user, token: res.body.data.accessToken as string };
}

describe('Phase 2: Double-Entry Ledger, Company Accounts, Wallets & Deposits', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('posts balanced opening balances, executes transfers, and reverses without deleting ledger entries', async () => {
    const admin = await createAndLogin('ADMIN', 'admin@test.local');
    const accounts = await createAndLogin('ACCOUNTS', 'acc@test.local');

    // Create HDFC Bank with ₹1,00,000 opening balance
    const bankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        accountName: 'HDFC Main Bank',
        accountType: 'BANK',
        bankName: 'HDFC Bank',
        accountNumber: '123456789012',
        openingBalanceMinor: 10000000
      });
    expect(bankRes.status).toBe(201);
    expect(bankRes.body.data.currentBalanceMinor).toBe(10000000);
    const bankId = bankRes.body.data._id;

    // Accounts user sees masked account number
    const listForAcc = await request(app)
      .get('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${accounts.token}`);
    expect(listForAcc.status).toBe(200);
    expect(listForAcc.body.data[0].accountNumber).toBe('********9012');

    // Create Petty Cash with ₹0 opening balance
    const cashRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        accountName: 'Office Cash Vault',
        accountType: 'CASH',
        openingBalanceMinor: 0
      });
    expect(cashRes.status).toBe(201);
    const cashId = cashRes.body.data._id;

    // Transfer ₹25,000 from Bank to Cash
    const transferRes = await request(app)
      .post('/api/v1/company-accounts/transfer')
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        sourceAccountId: bankId,
        destinationAccountId: cashId,
        amountMinor: 2500000,
        description: 'Cash replenishment'
      });
    expect(transferRes.status).toBe(201);
    const transferTxnId = transferRes.body.data._id;

    const bankAfter = await request(app)
      .get(`/api/v1/company-accounts/${bankId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    const cashAfter = await request(app)
      .get(`/api/v1/company-accounts/${cashId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(bankAfter.body.data.currentBalanceMinor).toBe(7500000);
    expect(cashAfter.body.data.currentBalanceMinor).toBe(2500000);

    // Reverse the transfer
    const revRes = await request(app)
      .post(`/api/v1/ledger/transactions/${transferTxnId}/reverse`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Entered wrong amount' });
    expect(revRes.status).toBe(201);

    // Original transaction remains in DB with status REVERSED
    const origTxn = await LedgerTransactionModel.findById(transferTxnId);
    expect(origTxn?.status).toBe('REVERSED');

    // Recomputed balances from ledger_entries match ₹1,00,000 and ₹0
    const recomputedBank = await ledgerService.recomputeCompanyAccountBalance(bankId);
    const recomputedCash = await ledgerService.recomputeCompanyAccountBalance(cashId);
    expect(recomputedBank).toBe(10000000);
    expect(recomputedCash).toBe(0);

    // All ledger entries globally balance: sum(debit) === sum(credit)
    const allEntries = await LedgerEntryModel.find().lean();
    const totalDebit = allEntries.reduce((s, e) => s + e.debitMinor, 0);
    const totalCredit = allEntries.reduce((s, e) => s + e.creditMinor, 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it('rejects unbalanced ledger postings and prevents duplicate idempotency postings', async () => {
    const admin = await createAndLogin('ADMIN', 'admin2@test.local');

    await expect(
      runInTransaction(async (session) => {
        await ledgerService.postTransaction(
          {
            idempotencyKey: 'bad-unbalanced',
            transactionType: 'ADJUSTMENT',
            referenceType: 'Test',
            referenceId: 'T1',
            description: 'Unbalanced entry',
            createdBy: admin.user._id,
            entries: [
              { coaCode: COA_CODES.CLIENT_PREPAID_LIABILITY, debitMinor: 500, creditMinor: 0 },
              { coaCode: COA_CODES.BOOKING_REVENUE, debitMinor: 0, creditMinor: 400 }
            ]
          },
          session
        );
      })
    ).rejects.toThrow(/Unbalanced transaction/i);

    // Idempotent posting test
    const first = await runInTransaction(async (session) =>
      ledgerService.postTransaction(
        {
          idempotencyKey: 'idem-key-123',
          transactionType: 'ADJUSTMENT',
          referenceType: 'Test',
          referenceId: 'T2',
          description: 'Idempotent entry',
          createdBy: admin.user._id,
          entries: [
            { coaCode: COA_CODES.EXCEPTIONAL_ADJUSTMENT, debitMinor: 1000, creditMinor: 0 },
            { coaCode: COA_CODES.BOOKING_REVENUE, debitMinor: 0, creditMinor: 1000 }
          ]
        },
        session
      )
    );

    const second = await runInTransaction(async (session) =>
      ledgerService.postTransaction(
        {
          idempotencyKey: 'idem-key-123',
          transactionType: 'ADJUSTMENT',
          referenceType: 'Test',
          referenceId: 'T2',
          description: 'Idempotent entry retry',
          createdBy: admin.user._id,
          entries: [
            { coaCode: COA_CODES.EXCEPTIONAL_ADJUSTMENT, debitMinor: 1000, creditMinor: 0 },
            { coaCode: COA_CODES.BOOKING_REVENUE, debitMinor: 0, creditMinor: 1000 }
          ]
        },
        session
      )
    );

    expect(second._id.toString()).toBe(first._id.toString());
    const count = await LedgerTransactionModel.countDocuments({ idempotencyKey: 'idem-key-123' });
    expect(count).toBe(1);
  });

  it('enforces deposit verification workflow, maker-checker, and client isolation', async () => {
    const admin = await createAndLogin('ADMIN', 'admin3@test.local');
    const accounts = await createAndLogin('ACCOUNTS', 'acc3@test.local');

    // Create Bank Account
    const bankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        accountName: 'ICICI Corporate',
        accountType: 'BANK',
        openingBalanceMinor: 0
      });
    const bankId = bankRes.body.data._id;

    // Create two clients with logins
    const c1Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        clientName: 'Acme Corp',
        email: 'acme@client.local',
        phone: '9999900001',
        assignedCreditLimitMinor: 1000000,
        loginPassword: 'Client@123'
      });
    expect(c1Res.status).toBe(201);
    const client1Id = c1Res.body.data.client._id;

    const c2Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        clientName: 'Beta Ltd',
        email: 'beta@client.local',
        phone: '9999900002',
        assignedCreditLimitMinor: 500000,
        loginPassword: 'Client@123'
      });
    const client2Id = c2Res.body.data.client._id;

    const c1Login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'acme@client.local', password: 'Client@123' });
    const c1Token = c1Login.body.data.accessToken;

    // Client 1 cannot read Client 2's statement
    const isoRes = await request(app)
      .get(`/api/v1/clients/${client2Id}/statement`)
      .set('Authorization', `Bearer ${c1Token}`);
    expect(isoRes.status).toBe(403);

    // Client 1 cannot deposit into Client 2's wallet (403)
    const clientDepDenied = await request(app)
      .post('/api/v1/deposits')
      .set('Authorization', `Bearer ${c1Token}`)
      .send({
        clientId: client2Id,
        companyAccountId: bankId,
        amountMinor: 2000000,
        paymentMethod: 'NEFT',
        paymentReference: 'UTR-987654321'
      });
    expect(clientDepDenied.status).toBe(403);

    // Accounts directly records verified ₹20,000 deposit -> immediately credits prepaid & company bank
    const depRes = await request(app)
      .post('/api/v1/deposits')
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        clientId: client1Id,
        companyAccountId: bankId,
        amountMinor: 2000000,
        paymentMethod: 'NEFT',
        paymentReference: 'UTR-987654321',
        notes: 'UTR matched'
      });
    expect(depRes.status).toBe(201);
    expect(depRes.body.data.deposit.status).toBe('APPROVED');

    // Verify prepaid balance, company account balance, and ledger consistency
    const walletAfter = await walletService.getWalletSummary(client1Id);
    expect(walletAfter.prepaidBalanceMinor).toBe(2000000);
    expect(walletAfter.totalAvailableSpendingPowerMinor).toBe(3000000); // 20k prepaid + 10k credit

    const consistency = await walletService.verifyLedgerConsistency(client1Id);
    expect(consistency.isConsistent).toBe(true);

    const bankCheck = await request(app)
      .get(`/api/v1/company-accounts/${bankId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(bankCheck.body.data.currentBalanceMinor).toBe(2000000);
  });

  it('adds balance to a specific company account via balanced double-entry posting', async () => {
    const admin = await createAndLogin('ADMIN', 'admin-addbal@p2.local');

    const accRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        accountName: 'HDFC Reserve',
        accountType: 'BANK',
        openingBalanceMinor: 1000000
      });
    expect(accRes.status).toBe(201);
    const accId = accRes.body.data._id;

    const addRes = await request(app)
      .post(`/api/v1/company-accounts/${accId}/add-balance`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        amountMinor: 500000,
        reference: 'UTR-TOPUP-01',
        description: 'Treasury top-up injection'
      });
    expect(addRes.status).toBe(201);
    expect(addRes.body.data.account.currentBalanceMinor).toBe(1500000);
    expect(addRes.body.data.transaction.totalDebitMinor).toBe(500000);
    expect(addRes.body.data.transaction.totalCreditMinor).toBe(500000);
  });

  it('settles outstanding client receivable first and credits remaining deposit to prepaid balance', async () => {
    const admin = await createAndLogin('ADMIN', 'admin-dep-settle@p2.local');
    const accounts = await createAndLogin('ACCOUNTS', 'acc-dep-settle@p2.local');

    const bankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ accountName: 'Settlement Bank', accountType: 'BANK', openingBalanceMinor: 5000000 });
    const bankId = bankRes.body.data._id;

    const clientRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        clientName: 'Credit User',
        email: 'credituser@p2.local',
        phone: '9888811111',
        assignedCreditLimitMinor: 5000000,
        loginPassword: 'Client@123'
      });
    const clientId = clientRes.body.data.client._id;

    const cLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'credituser@p2.local', password: 'Client@123' });
    const clientToken = cLogin.body.data.accessToken;

    // Client spends ₹5,000 on credit -> receivable becomes ₹5,000
    const reqRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        remarks: 'Office travel booking',
        bookingAmountMinor: 500000
      });
    expect(reqRes.status).toBe(201);

    const approveRes = await request(app)
      .post(`/api/v1/bookings/${reqRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({ companyAccountId: bankId, paymentMethod: 'BANK_TRANSFER' });
    expect(approveRes.status).toBe(200);

    const midWallet = await walletService.getWalletSummary(clientId);
    expect(midWallet.outstandingReceivableMinor).toBe(500000);
    expect(midWallet.prepaidBalanceMinor).toBe(0);

    // Accounts records ₹10,000 deposit -> settles ₹5,000 receivable, credits ₹5,000 to prepaid!
    const depRes = await request(app)
      .post('/api/v1/deposits')
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        clientId,
        companyAccountId: bankId,
        amountMinor: 1000000,
        paymentMethod: 'NEFT',
        paymentReference: 'UTR-SETTLE-10K'
      });
    expect(depRes.status).toBe(201);
    expect(depRes.body.data.breakdown).toEqual({
      receivableSettledMinor: 500000,
      prepaidCreditedMinor: 500000
    });

    const finalWallet = await walletService.getWalletSummary(clientId);
    expect(finalWallet.outstandingReceivableMinor).toBe(0);
    expect(finalWallet.prepaidBalanceMinor).toBe(500000);
    expect(finalWallet.availableCreditMinor).toBe(5000000);

    const consistency = await walletService.verifyLedgerConsistency(clientId);
    expect(consistency.isConsistent).toBe(true);
  });
});
