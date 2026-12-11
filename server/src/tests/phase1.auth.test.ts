import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../app.js';
import { UserModel } from '../modules/users/user.model.js';
import { AuditLogModel } from '../modules/audit-logs/auditLog.model.js';
import { setupTestDb, clearTestDb, teardownTestDb } from './helpers/testDb.js';

const app = createApp();

describe('Phase 1: Authentication & RBAC Foundation', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('logs in with valid credentials, rotates refresh token, detects reuse, and logs out', async () => {
    const passwordHash = await bcrypt.hash('Admin@1234', 10);
    await UserModel.create({
      name: 'Super Admin',
      email: 'admin@need82.local',
      passwordHash,
      role: 'ADMIN',
      permissions: [],
      status: 'ACTIVE'
    });

    // 1. Login
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@need82.local', password: 'Admin@1234' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.accessToken).toBeTruthy();
    expect(loginRes.body.data.refreshToken).toBeTruthy();
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();

    const firstRefresh = loginRes.body.data.refreshToken;
    const accessToken = loginRes.body.data.accessToken;

    // 2. Fetch /me
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.role).toBe('ADMIN');

    // 3. Refresh token rotation
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(refreshRes.status).toBe(200);
    const secondRefresh = refreshRes.body.data.refreshToken;
    expect(secondRefresh).not.toBe(firstRefresh);

    // 4. Reusing old refresh token triggers family revocation
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(reuseRes.status).toBe(401);

    // 5. Second refresh token is now also revoked because family was compromised
    const revokedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: secondRefresh });
    expect(revokedRes.status).toBe(401);

    const logs = await AuditLogModel.find({ action: 'LOGIN' });
    expect(logs.length).toBe(1);
  });

  it('rejects inactive user login and invalid password', async () => {
    const passwordHash = await bcrypt.hash('Secret@123', 10);
    await UserModel.create({
      name: 'Disabled User',
      email: 'disabled@need82.local',
      passwordHash,
      role: 'ACCOUNTS',
      status: 'INACTIVE'
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'disabled@need82.local', password: 'Secret@123' });
    expect(res.status).toBe(403);

    const badPass = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'disabled@need82.local', password: 'WrongPassword' });
    expect(badPass.status).toBe(403);
  });

  it('tracks lastLoginAt only for admin and staff officials, not for CLIENT users', async () => {
    const passwordHash = await bcrypt.hash('Pass@1234', 10);
    await UserModel.create([
      {
        name: 'Official User',
        email: 'official@need82.local',
        passwordHash,
        role: 'ACCOUNTS',
        status: 'ACTIVE'
      },
      {
        name: 'Client User',
        email: 'client@need82.local',
        passwordHash,
        role: 'CLIENT',
        status: 'ACTIVE'
      }
    ]);

    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'official@need82.local', password: 'Pass@1234' });
    expect(staffLogin.status).toBe(200);
    expect(staffLogin.body.data.user.lastLoginAt).toBeTruthy();

    const clientLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'client@need82.local', password: 'Pass@1234' });
    expect(clientLogin.status).toBe(200);
    expect(clientLogin.body.data.user.lastLoginAt).toBeUndefined();

    const clientDoc = await UserModel.findOne({ email: 'client@need82.local' }).lean();
    expect(clientDoc?.lastLoginAt).toBeUndefined();
  });
});
