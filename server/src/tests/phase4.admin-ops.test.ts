import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { PERMISSIONS } from '../config/constants.js';
import { UserModel } from '../modules/users/user.model.js';
import { walletService } from '../modules/wallets/wallet.service.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './helpers/testDb.js';

const app = createApp();

async function loginAdmin() {
  const passwordHash = await bcrypt.hash('Admin@1234', 10);
  await UserModel.create({
    name: 'Admin',
    email: 'admin@p4.local',
    passwordHash,
    role: 'ADMIN',
    status: 'ACTIVE'
  });
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'admin@p4.local', password: 'Admin@1234' });
  return res.body.data.accessToken as string;
}

describe('Phase 4: Accounts User Management, Expenses, Maker-Checker Approvals & Audit Logs', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('manages Accounts permissions, enforces maker-checker on expenses & adjustments, and logs audit events', async () => {
    const adminToken = await loginAdmin();

    // Create two Accounts users with limited permissions
    const acc1Create = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Acc Maker',
        email: 'maker@p4.local',
        password: 'Maker@1234',
        role: 'ACCOUNTS',
        permissions: [
          PERMISSIONS.ACCOUNTS_READ,
          PERMISSIONS.CLIENTS_READ,
          PERMISSIONS.CLIENTS_ADJUSTMENT_REQUEST
        ]
      });
    expect(acc1Create.status).toBe(201);
    const acc1Id = acc1Create.body.data._id;

    const acc2Create = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Acc Checker',
        email: 'checker@p4.local',
        password: 'Checker@1234',
        role: 'ACCOUNTS',
        permissions: [PERMISSIONS.ACCOUNTS_READ]
      });
    expect(acc2Create.status).toBe(201);

    const makerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'maker@p4.local', password: 'Maker@1234' });
    const makerToken = makerLogin.body.data.accessToken;

    const checkerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'checker@p4.local', password: 'Checker@1234' });
    const checkerToken = checkerLogin.body.data.accessToken;

    // Maker lacks accounts:transfer permission -> 403
    const transferDenied = await request(app)
      .post('/api/v1/company-accounts/transfer')
      .set('Authorization', `Bearer ${makerToken}`)
      .send({
        sourceAccountId: '000000000000000000000001',
        destinationAccountId: '000000000000000000000002',
        amountMinor: 1000,
        description: 'Denied'
      });
    expect(transferDenied.status).toBe(403);

    // Maker lacks accounts:create permission -> 403
    const createAccDenied = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${makerToken}`)
      .send({ accountName: 'Unauthorized Bank', accountType: 'BANK', openingBalanceMinor: 0 });
    expect(createAccDenied.status).toBe(403);

    // Grant accounts:create permission to Checker and verify Accounts user can add company account
    await request(app)
      .patch(`/api/v1/users/${checkerLogin.body.data.user.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        permissions: [
          PERMISSIONS.ACCOUNTS_READ,
          PERMISSIONS.ACCOUNTS_CREATE
        ]
      });

    const createAccAllowed = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${checkerToken}`)
      .send({
        accountName: 'Accounts Created Bank',
        accountType: 'BANK',
        openingBalanceMinor: 100000
      });
    expect(createAccAllowed.status).toBe(201);

    // Create client & request balance adjustment
    const clientRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientName: 'Delta Inc',
        email: 'delta@client.local',
        phone: '9666600001',
        assignedCreditLimitMinor: 100000
      });
    const clientId = clientRes.body.data.client._id;

    const adjReq = await request(app)
      .post('/api/v1/approvals/balance-adjustment')
      .set('Authorization', `Bearer ${makerToken}`)
      .send({
        clientId,
        targetWallet: 'PREPAID',
        direction: 'CREDIT',
        amountMinor: 250000,
        reason: 'Promotional credit compensation'
      });
    expect(adjReq.status).toBe(201);

    // Checker (ACCOUNTS) cannot decide balance adjustment (ADMIN only)
    const accDecide = await request(app)
      .post(`/api/v1/approvals/${adjReq.body.data._id}/decide`)
      .set('Authorization', `Bearer ${checkerToken}`)
      .send({ decision: 'APPROVED' });
    expect(accDecide.status).toBe(403);

    // Admin approves adjustment -> client prepaid wallet becomes ₹2,500
    const adminDecide = await request(app)
      .post(`/api/v1/approvals/${adjReq.body.data._id}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', decisionNote: 'Verified by Admin' });
    expect(adminDecide.status).toBe(200);

    const w = await walletService.getWalletSummary(clientId);
    expect(w.prepaidBalanceMinor).toBe(250000);

    // Admin resets Acc1 password -> revokes Acc1 refresh tokens
    const resetRes = await request(app)
      .post(`/api/v1/users/${acc1Id}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ newPassword: 'NewPass@1234', reason: 'Security rotation' });
    expect(resetRes.status).toBe(200);

    const refreshAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: makerLogin.body.data.refreshToken });
    expect(refreshAfterReset.status).toBe(401);

    // Audit logs recorded all sensitive actions
    const logsRes = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.data.length).toBeGreaterThanOrEqual(6);
  });

  it('enforces clients:auto_approve_config grant/revoke and auto-approves general spend requests below high-value threshold', async () => {
    const adminToken = await loginAdmin();

    // Create Accounts user without clients:auto_approve_config
    const accCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Acc Ops',
        email: 'accops@p4.local',
        password: 'AccOps@1234',
        role: 'ACCOUNTS',
        permissions: [PERMISSIONS.CLIENTS_READ, PERMISSIONS.BOOKINGS_READ]
      });
    expect(accCreate.status).toBe(201);
    const accUserId = accCreate.body.data._id;

    const accLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'accops@p4.local', password: 'AccOps@1234' });
    const accToken = accLogin.body.data.accessToken;

    // Create client with ₹1,50,000 credit limit so both normal and high-value spend requests fit spending power
    const clientCreate = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientName: 'AutoApprove Client',
        email: 'auto@client.local',
        phone: '9888877777',
        assignedCreditLimitMinor: 15000000,
        loginPassword: 'Client@1234'
      });
    expect(clientCreate.status).toBe(201);
    const clientId = clientCreate.body.data.client._id;
    expect(clientCreate.body.data.client.autoApproveSpend).toBe(false);

    const clientLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'auto@client.local', password: 'Client@1234' });
    const clientToken = clientLogin.body.data.accessToken;

    // 1. Accounts without clients:auto_approve_config receives 403
    const deniedToggle = await request(app)
      .patch(`/api/v1/clients/${clientId}/auto-approve`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({ autoApproveSpend: true });
    expect(deniedToggle.status).toBe(403);

    // 2. Admin grants clients:auto_approve_config -> Accounts enables autoApproveSpend
    const grantRes = await request(app)
      .patch(`/api/v1/users/${accUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        permissions: [
          PERMISSIONS.CLIENTS_READ,
          PERMISSIONS.BOOKINGS_READ,
          PERMISSIONS.CLIENTS_AUTO_APPROVE_CONFIG
        ]
      });
    expect(grantRes.status).toBe(200);

    const enabledRes = await request(app)
      .patch(`/api/v1/clients/${clientId}/auto-approve`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({ autoApproveSpend: true, reason: 'Trusted corporate client' });
    expect(enabledRes.status).toBe(200);
    expect(enabledRes.body.data.client.autoApproveSpend).toBe(true);

    // 3. Client submits GENERAL spend request below ₹1,00,000 threshold -> auto-APPROVED
    const normalSpend = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        remarks: 'Client operational expense disbursement',
        bookingAmountMinor: 500000
      });
    expect(normalSpend.status).toBe(201);
    expect(normalSpend.body.data.bookingStatus).toBe('APPROVED');

    // 3b. When an active Company Account exists, auto-approve immediately deducts from Company Account -> CONFIRMED & PAID
    const autoBankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ accountName: 'Auto Deduct Bank', accountType: 'BANK', openingBalanceMinor: 2000000 });
    expect(autoBankRes.status).toBe(201);
    const autoBankId = autoBankRes.body.data._id;

    const autoDeductSpend = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        remarks: 'Auto-approved direct bank deduction',
        bookingAmountMinor: 300000
      });
    expect(autoDeductSpend.status).toBe(201);
    expect(autoDeductSpend.body.data.bookingStatus).toBe('CONFIRMED');
    expect(autoDeductSpend.body.data.paymentStatus).toBe('PAID');

    const autoBankAfter = await request(app)
      .get(`/api/v1/company-accounts/${autoBankId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(autoBankAfter.body.data.currentBalanceMinor).toBe(1700000); // 20,000 - 3,000

    // 4. Client submits GENERAL spend request >= ₹1,00,000 threshold -> stays REQUESTED for Admin
    const highValueSpend = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        remarks: 'Large enterprise settlement exceeding threshold',
        bookingAmountMinor: 10500000
      });
    expect(highValueSpend.status).toBe(201);
    expect(highValueSpend.body.data.bookingStatus).toBe('REQUESTED');

    // 5. Admin revokes clients:auto_approve_config -> Accounts receives 403 again
    const revokeRes = await request(app)
      .patch(`/api/v1/users/${accUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        permissions: [PERMISSIONS.CLIENTS_READ, PERMISSIONS.BOOKINGS_READ]
      });
    expect(revokeRes.status).toBe(200);

    const revokedToggle = await request(app)
      .patch(`/api/v1/clients/${clientId}/auto-approve`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({ autoApproveSpend: false });
    expect(revokedToggle.status).toBe(403);
  });

  it('creates custom roles saved in database and allows assigning them to staff users with scoped RBAC', async () => {
    const adminToken = await loginAdmin();

    // Admin creates a custom role
    const roleRes = await request(app)
      .post('/api/v1/users/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Finance Manager',
        description: 'Senior accounts reviewer',
        defaultPermissions: [PERMISSIONS.CLIENTS_READ, PERMISSIONS.CLIENTS_AUTO_APPROVE_CONFIG]
      });
    expect(roleRes.status).toBe(201);
    expect(roleRes.body.data.name).toBe('FINANCE_MANAGER');

    // Listing roles returns built-in + custom persisted role
    const listRoles = await request(app)
      .get('/api/v1/users/roles')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRoles.status).toBe(200);
    expect(listRoles.body.data.some((r: any) => r.name === 'FINANCE_MANAGER')).toBe(true);

    // Admin creates a user assigned to custom role FINANCE_MANAGER
    const staffCreate = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'FM Staff',
        email: 'fm@p4.local',
        password: 'FmPass@1234',
        role: 'FINANCE_MANAGER',
        permissions: [PERMISSIONS.CLIENTS_READ, PERMISSIONS.CLIENTS_AUTO_APPROVE_CONFIG]
      });
    expect(staffCreate.status).toBe(201);
    expect(staffCreate.body.data.role).toBe('FINANCE_MANAGER');

    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'fm@p4.local', password: 'FmPass@1234' });
    const staffToken = staffLogin.body.data.accessToken;

    // Staff with custom role passes scoped permission endpoints and staff dashboards, blocked on ADMIN-only routes
    const clientsList = await request(app)
      .get('/api/v1/clients')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(clientsList.status).toBe(200);

    const adminOnlyLogs = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(adminOnlyLogs.status).toBe(403);
  });
});
