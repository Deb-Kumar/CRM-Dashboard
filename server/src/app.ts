import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.middleware.js';
import authRoutes from './modules/auth/auth.routes.js';
import chartOfAccountRoutes from './modules/chart-of-accounts/chartOfAccount.routes.js';
import companyAccountRoutes from './modules/company-accounts/companyAccount.routes.js';
import clientRoutes from './modules/clients/client.routes.js';
import walletRoutes from './modules/wallets/wallet.routes.js';
import ledgerRoutes from './modules/ledger/ledger.routes.js';
import depositRoutes from './modules/deposits/deposit.routes.js';
import bookingRoutes from './modules/bookings/booking.routes.js';
import bookingPaymentRoutes from './modules/booking-payments/bookingPayment.routes.js';
import userRoutes from './modules/users/user.routes.js';
import approvalRoutes from './modules/approvals/approval.routes.js';
import auditLogRoutes from './modules/audit-logs/auditLog.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import settingRoutes from './modules/settings/setting.routes.js';
import reportRoutes from './modules/reports/report.routes.js';
import reconciliationRoutes from './modules/reconciliation/reconciliation.routes.js';
import googleSheetsRoutes from './modules/google-sheets/googleSheets.routes.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true
    })
  );
  app.use(
    rateLimit({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.NODE_ENV === 'test' || env.NODE_ENV === 'development' ? 10000 : env.RATE_LIMIT_MAX,
      skip: (req) => req.method === 'GET',
      standardHeaders: true,
      legacyHeaders: false
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use((req, _res, next) => {
    req.requestId = crypto.randomUUID();
    next();
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString()
      }
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/chart-of-accounts', chartOfAccountRoutes);
  app.use('/api/v1/company-accounts', companyAccountRoutes);
  app.use('/api/v1/clients', clientRoutes);
  app.use('/api/v1/wallets', walletRoutes);
  app.use('/api/v1/ledger', ledgerRoutes);
  app.use('/api/v1/deposits', depositRoutes);
  app.use('/api/v1/bookings', bookingRoutes);
  app.use('/api/v1/booking-payments', bookingPaymentRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/approvals', approvalRoutes);
  app.use('/api/v1/audit-logs', auditLogRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/settings', settingRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/reconciliation', reconciliationRoutes);
  app.use('/api/v1/google-sheets', googleSheetsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
