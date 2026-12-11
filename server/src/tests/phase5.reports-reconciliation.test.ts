import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { ALL_ACCOUNTS_PERMISSIONS } from '../config/constants.js';
import { UserModel } from '../modules/users/user.model.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './helpers/testDb.js';

const app = createApp();

async function createAndLogin(role: 'ADMIN' | 'ACCOUNTS', email: string) {
  const passwordHash = await bcrypt.hash('Pass@1234', 10);
  await UserModel.create({
    name: `${role} User`,
    email,
    passwordHash,
    role,
    permissions: role === 'ACCOUNTS' ? ALL_ACCOUNTS_PERMISSIONS : [],
    status: 'ACTIVE'
  });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Pass@1234' });
  return res.body.data.accessToken as string;
}

describe('Phase 5: Dashboards, Reports, Exports (CSV/XLSX/PDF) & Bank Reconciliation', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('computes real dashboards, P&L, streams CSV/XLSX/PDF exports, and runs bank reconciliation', async () => {
    const adminToken = await createAndLogin('ADMIN', 'admin@p5.local');
    const accToken = await createAndLogin('ACCOUNTS', 'acc@p5.local');

    // Create Bank (₹1,00,000) & Cash (₹20,000)
    const bankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountName: 'SBI Current',
        accountType: 'BANK',
        accountNumber: '9876543210',
        openingBalanceMinor: 10000000
      });
    const bankId = bankRes.body.data._id;

    await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountName: 'Cash Drawer',
        accountType: 'CASH',
        openingBalanceMinor: 2000000
      });

    // Create client & login
    const clientRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientName: 'Orion Travels',
        email: 'orion@client.local',
        phone: '9555500001',
        assignedCreditLimitMinor: 5000000,
        loginPassword: 'Client@123'
      });
    const clientId = clientRes.body.data.client._id;
    const clientLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'orion@client.local', password: 'Client@123' });
    const clientToken = clientLogin.body.data.accessToken;

    // Accounts records ₹30,000 deposit directly
    const depRes = await request(app)
      .post('/api/v1/deposits')
      .set('Authorization', `Bearer ${accToken}`)
      .send({
        clientId,
        companyAccountId: bankId,
        amountMinor: 3000000,
        paymentMethod: 'NEFT',
        paymentReference: 'NEFT-555'
      });
    expect(depRes.status).toBe(201);

    // Confirm Flight booking: charge ₹25,000, supplier cost ₹20,000 (Gross Profit ₹5,000)
    const bkRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'FLIGHT',
        serviceDetails: { origin: 'BOM', destination: 'SIN', departureDate: '2026-12-30' },
        bookingAmountMinor: 2500000
      });
    await request(app)
      .post(`/api/v1/bookings/${bkRes.body.data._id}/confirm`)
      .set('Authorization', `Bearer ${accToken}`)
      .send({ supplierCostMinor: 2000000 });

    // Check Admin Dashboard
    const adminDash = await request(app)
      .get('/api/v1/reports/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDash.status).toBe(200);
    expect(adminDash.body.data.stats.totalBankBalanceMinor).toBe(13000000); // 100k + 30k
    expect(adminDash.body.data.stats.totalCashBalanceMinor).toBe(2000000);
    expect(adminDash.body.data.stats.totalCompanyFundsMinor).toBe(15000000);
    expect(adminDash.body.data.stats.totalClientPrepaidMinor).toBe(500000); // 30k - 25k

    // Check Accounts & Client Dashboards
    const accDash = await request(app)
      .get('/api/v1/reports/dashboard/accounts')
      .set('Authorization', `Bearer ${accToken}`);
    expect(accDash.status).toBe(200);
    expect(accDash.body.data.stats.todayDepositsMinor).toBe(3000000);

    const clientDash = await request(app)
      .get('/api/v1/reports/dashboard/client')
      .set('Authorization', `Bearer ${clientToken}`);
    expect(clientDash.status).toBe(200);
    expect(clientDash.body.data.stats.availablePrepaidMinor).toBe(500000);
    expect(clientDash.body.data.stats.confirmedBookings).toBe(1);

    // Check Profit & Loss accuracy
    const pnlRes = await request(app)
      .get('/api/v1/reports/profit-and-loss')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pnlRes.status).toBe(200);
    expect(pnlRes.body.data.grossProfitMinor).toBe(500000);
    expect(pnlRes.body.data.netProfitMinor).toBe(500000);

    // Check CSV, XLSX, and PDF streaming exports
    const csvRes = await request(app)
      .get('/api/v1/reports/bookings?format=csv')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Booking Code');

    const txnCsvRes = await request(app)
      .get('/api/v1/reports/daily-transactions?format=csv')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(txnCsvRes.status).toBe(200);
    expect(txnCsvRes.text).toContain('Account,Account Number');
    expect(txnCsvRes.text).toContain('******3210');

    const binaryParser = (res: any, callback: (err: Error | null, body: Buffer) => void) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    };

    const xlsxRes = await request(app)
      .get('/api/v1/reports/profit-and-loss?format=xlsx')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml');
    expect((xlsxRes.body as Buffer).subarray(0, 2).toString()).toBe('PK');

    const pdfRes = await request(app)
      .get('/api/v1/reports/deposits?format=pdf')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect((pdfRes.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    // Client cannot access P&L report
    const clientPnlDenied = await request(app)
      .get('/api/v1/reports/profit-and-loss')
      .set('Authorization', `Bearer ${clientToken}`);
    expect(clientPnlDenied.status).toBe(403);

    // Bank Reconciliation matching test
    const todayIso = new Date().toISOString().slice(0, 10);
    const recRes = await request(app)
      .post('/api/v1/reconciliation')
      .set('Authorization', `Bearer ${accToken}`)
      .send({
        companyAccountId: bankId,
        periodStart: todayIso,
        periodEnd: todayIso,
        statementOpeningMinor: 0,
        statementClosingMinor: 13000000,
        statementLines: [
          {
            statementDate: todayIso,
            statementRef: bankId,
            description: 'Opening Balance',
            statementAmountMinor: 10000000,
            direction: 'CREDIT'
          },
          {
            statementDate: todayIso,
            description: 'Client Deposit',
            statementAmountMinor: 3000000,
            direction: 'CREDIT'
          }
        ]
      });
    expect(recRes.status).toBe(201);
    expect(recRes.body.data.status).toBe('RECONCILED');
    expect(recRes.body.data.differenceMinor).toBe(0);
    expect(recRes.body.data.summary.matchedCount).toBe(2);
  });
});
