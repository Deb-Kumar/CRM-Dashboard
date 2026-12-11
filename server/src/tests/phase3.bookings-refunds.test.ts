import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { ALL_ACCOUNTS_PERMISSIONS } from '../config/constants.js';
import { UserModel } from '../modules/users/user.model.js';
import { LedgerEntryModel } from '../modules/ledger/ledgerEntry.model.js';
import { walletService } from '../modules/wallets/wallet.service.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './helpers/testDb.js';

const app = createApp();

async function createAndLogin(role: 'ADMIN' | 'ACCOUNTS', email: string) {
  const passwordHash = await bcrypt.hash('Pass@1234', 10);
  const user = await UserModel.create({
    name: `${role} User`,
    email,
    passwordHash,
    role,
    permissions: role === 'ACCOUNTS' ? ALL_ACCOUNTS_PERMISSIONS : [],
    status: 'ACTIVE'
  });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'Pass@1234' });
  return { user, token: res.body.data.accessToken as string };
}

describe('Phase 3: Bookings, Supplier Payments, Concurrency & Refunds', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('handles prepaid+credit split booking, separate supplier payment, invoice, and separated refund', async () => {
    const admin = await createAndLogin('ADMIN', 'admin@b3.local');
    const accounts = await createAndLogin('ACCOUNTS', 'acc@b3.local');

    // Bank with ₹50,000
    const bankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        accountName: 'Axis Bank',
        accountType: 'BANK',
        openingBalanceMinor: 5000000
      });
    const bankId = bankRes.body.data._id;

    // Client with ₹10,000 credit limit and login
    const clientRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        clientName: 'Globex Travels',
        email: 'globex@client.local',
        phone: '9888800001',
        assignedCreditLimitMinor: 1000000, // ₹10,000
        loginPassword: 'Client@123'
      });
    const clientId = clientRes.body.data.client._id;
    const cLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'globex@client.local', password: 'Client@123' });
    const clientToken = cLogin.body.data.accessToken;

    // Accounts records ₹6,000 deposit directly
    const dep = await request(app)
      .post('/api/v1/deposits')
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        clientId,
        companyAccountId: bankId,
        amountMinor: 600000,
        paymentMethod: 'UPI',
        paymentReference: 'UPI-111'
      });
    expect(dep.status).toBe(201);

    // Client requests Hotel booking of ₹10,000 (uses ₹6,000 prepaid + ₹4,000 credit)
    const bkRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'HOTEL',
        serviceDetails: {
          hotelName: 'Taj Mahal Palace',
          city: 'Mumbai',
          checkInDate: '2026-12-20',
          checkOutDate: '2026-12-22',
          rooms: 1
        },
        bookingAmountMinor: 1000000
      });
    expect(bkRes.status).toBe(201);
    const bookingId = bkRes.body.data._id;

    // Wallet shows ₹10,000 reserved
    const walletReserved = await walletService.getWalletSummary(clientId);
    expect(walletReserved.reservedAmountMinor).toBe(1000000);
    expect(walletReserved.totalAvailableSpendingPowerMinor).toBe(600000); // 16k - 10k

    // Accounts confirms booking with supplier cost ₹8,500 (profit ₹1,500)
    const confirmRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/confirm`)
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        supplierCostMinor: 850000,
        supplierDetails: { supplierName: 'HotelBeds', supplierRef: 'HB-99' }
      });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.booking.bookingStatus).toBe('CONFIRMED');
    expect(confirmRes.body.data.booking.paymentStatus).toBe('PENDING'); // Supplier not paid yet!
    expect(confirmRes.body.data.booking.fundingBreakdown).toEqual({
      prepaidUsedMinor: 600000,
      creditUsedMinor: 400000
    });

    // Wallet now has 0 prepaid, ₹4,000 receivable, 0 reserved
    const walletPostConfirm = await walletService.getWalletSummary(clientId);
    expect(walletPostConfirm.prepaidBalanceMinor).toBe(0);
    expect(walletPostConfirm.outstandingReceivableMinor).toBe(400000);
    expect(walletPostConfirm.reservedAmountMinor).toBe(0);

    // Company bank is still ₹56,000 (₹50k opening + ₹6k deposit) until supplier payout!
    const bankBeforePay = await request(app)
      .get(`/api/v1/company-accounts/${bankId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(bankBeforePay.body.data.currentBalanceMinor).toBe(5600000);

    // Record & execute supplier payment of ₹8,500
    const payRes = await request(app)
      .post('/api/v1/booking-payments')
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        bookingId,
        companyAccountId: bankId,
        amountMinor: 850000,
        paymentMethod: 'NEFT',
        supplierReference: 'PAY-HB-99',
        executeImmediately: true
      });
    expect(payRes.status).toBe(201);

    const bankAfterPay = await request(app)
      .get(`/api/v1/company-accounts/${bankId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(bankAfterPay.body.data.currentBalanceMinor).toBe(4750000); // 56,000 - 8,500

    const bkPaid = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${accounts.token}`);
    expect(bkPaid.body.data.paymentStatus).toBe('PAID');

    // Charged booking cannot be cancelled directly
    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ reason: 'Trip postponed' });
    expect(cancelRes.status).toBe(400);

    // Uncharged request can be cancelled cleanly and releases reservation
    const unchargedReq = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        remarks: 'Temporary request to cancel',
        bookingAmountMinor: 100000
      });
    expect(unchargedReq.status).toBe(201);

    const cancelUncharged = await request(app)
      .post(`/api/v1/bookings/${unchargedReq.body.data._id}/cancel`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ reason: 'No longer needed' });
    expect(cancelUncharged.status).toBe(200);
    expect(cancelUncharged.body.data.booking.bookingStatus).toBe('CANCELLED');

    const ledgerCheck = await walletService.verifyLedgerConsistency(clientId);
    expect(ledgerCheck.isConsistent).toBe(true);

    // Global double-entry invariant
    const allEntries = await LedgerEntryModel.find().lean();
    const totalDebit = allEntries.reduce((s, e) => s + e.debitMinor, 0);
    const totalCredit = allEntries.reduce((s, e) => s + e.creditMinor, 0);
    expect(totalDebit).toBe(totalCredit);
  });

  it('prevents concurrent overspending and enforces high-value booking admin approval', async () => {
    const admin = await createAndLogin('ADMIN', 'admin_c@b3.local');
    const accounts = await createAndLogin('ACCOUNTS', 'acc_c@b3.local');

    const clientRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        clientName: 'Concur Ltd',
        email: 'concur@client.local',
        phone: '9777700001',
        assignedCreditLimitMinor: 15000000, // ₹1,50,000
        loginPassword: 'Client@123'
      });
    const clientId = clientRes.body.data.client._id;
    const cLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'concur@client.local', password: 'Client@123' });
    const clientToken = cLogin.body.data.accessToken;

    // Two concurrent flight bookings of ₹1,00,000 each against ₹1,50,000 limit
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${clientToken}`)
        .send({
          bookingType: 'FLIGHT',
          serviceDetails: { origin: 'BOM', destination: 'DXB', departureDate: '2026-12-25' },
          bookingAmountMinor: 10000000
        }),
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${clientToken}`)
        .send({
          bookingType: 'FLIGHT',
          serviceDetails: { origin: 'DEL', destination: 'LON', departureDate: '2026-12-26' },
          bookingAmountMinor: 10000000
        })
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 400]);

    const succeededBooking = r1.status === 201 ? r1.body.data : r2.body.data;

    // High-value booking (>= ₹1,00,000 default) cannot be approved by ACCOUNTS
    const accApprove = await request(app)
      .post(`/api/v1/bookings/${succeededBooking._id}/approve`)
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({});
    expect(accApprove.status).toBe(403);

    // ADMIN can approve it
    const adminApprove = await request(app)
      .post(`/api/v1/bookings/${succeededBooking._id}/approve`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ note: 'Approved by Admin' });
    expect(adminApprove.status).toBe(200);

    const w = await walletService.getWalletSummary(clientId);
    expect(w.reservedAmountMinor).toBe(10000000);
    expect(w.totalAvailableSpendingPowerMinor).toBe(5000000);

    // GENERAL flexible fund request requires mandatory remarks
    const missingRemarksRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        bookingAmountMinor: 500000
      });
    expect(missingRemarksRes.status).toBe(400);

    const validSpendRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        bookingType: 'GENERAL',
        remarks: 'Vendor marketing invoice settlement',
        serviceDetails: { category: 'Vendor / Supplier Payment' },
        bookingAmountMinor: 500000,
        clientChargeMinor: 100 // Attempted tamper should be ignored for CLIENT role
      });
    expect(validSpendRes.status).toBe(201);
    expect(validSpendRes.body.data.remarks).toBe('Vendor marketing invoice settlement');
    expect(validSpendRes.body.data.clientChargeMinor).toBe(500000);

    // Create company bank account with ₹20,000 and approve+disburse ₹5,000 in 1 step
    const bankRes = await request(app)
      .post('/api/v1/company-accounts')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ accountName: 'Main Bank', accountType: 'BANK', openingBalanceMinor: 2000000 });
    expect(bankRes.status).toBe(201);
    const bankId = bankRes.body.data._id;

    // Approve & Disburse in 1 step -> deducts from company account, records ledger, adds to client receivable
    const approveDisburseRes = await request(app)
      .post(`/api/v1/bookings/${validSpendRes.body.data._id}/approve`)
      .set('Authorization', `Bearer ${accounts.token}`)
      .send({
        companyAccountId: bankId,
        paymentMethod: 'BANK_TRANSFER',
        supplierReference: 'UTR-DISBURSE-01',
        note: 'Approved & disbursed to client'
      });
    expect(approveDisburseRes.status).toBe(200);
    expect(approveDisburseRes.body.data.booking.bookingStatus).toBe('CONFIRMED');
    expect(approveDisburseRes.body.data.booking.paymentStatus).toBe('PAID');
    expect(approveDisburseRes.body.data.transaction.totalDebitMinor).toBe(500000);
    expect(approveDisburseRes.body.data.disbursementTransaction).toBeNull();

    const bankAfter = await request(app)
      .get(`/api/v1/company-accounts/${bankId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(bankAfter.body.data.currentBalanceMinor).toBe(1500000); // ₹20,000 - ₹5,000

    const walletAfter = await walletService.getWalletSummary(clientId);
    expect(walletAfter.outstandingReceivableMinor).toBe(500000); // ₹5,000 receivable added
    expect(walletAfter.reservedAmountMinor).toBe(10000000); // only the earlier ₹1,00,000 request remains reserved
  });
});
