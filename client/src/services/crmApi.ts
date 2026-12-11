import { api } from './api';

export const crmApi = {
  // Dashboards
  getAdminDashboard: () => api.get('/reports/dashboard/admin').then((r) => r.data.data),
  getAccountsDashboard: () => api.get('/reports/dashboard/accounts').then((r) => r.data.data),
  getClientDashboard: () => api.get('/reports/dashboard/client').then((r) => r.data.data),

  // Company Accounts & COA
  getCoa: () => api.get('/chart-of-accounts').then((r) => r.data.data),
  getCompanyAccounts: (params?: Record<string, unknown>) =>
    api.get('/company-accounts', { params }).then((r) => r.data.data),
  getCompanyAccount: (id: string, reveal = false) =>
    api.get(`/company-accounts/${id}`, { params: reveal ? { reveal: 'true' } : undefined }).then((r) => r.data.data),
  createCompanyAccount: (body: Record<string, unknown>) =>
    api.post('/company-accounts', body).then((r) => r.data.data),
  updateCompanyAccount: (id: string, body: Record<string, unknown>) =>
    api.patch(`/company-accounts/${id}`, body).then((r) => r.data.data),
  addCompanyAccountBalance: (id: string, body: Record<string, unknown>) =>
    api.post(`/company-accounts/${id}/add-balance`, body).then((r) => r.data.data),
  transferFunds: (body: Record<string, unknown>) =>
    api.post('/company-accounts/transfer', body).then((r) => r.data.data),
  getAccountStatement: (id: string, params?: Record<string, unknown>) =>
    api.get(`/company-accounts/${id}/statement`, { params }).then((r) => r.data),

  // Clients & Wallets
  getClients: (params?: Record<string, unknown>) =>
    api.get('/clients', { params }).then((r) => r.data),
  createClient: (body: Record<string, unknown>) =>
    api.post('/clients', body).then((r) => r.data.data),
  getClientDetails: (id: string) =>
    api.get(`/clients/${id}`).then((r) => r.data.data),
  getMyClientProfile: () => api.get('/clients/me').then((r) => r.data.data),
  updateClient: (id: string, body: Record<string, unknown>) =>
    api.patch(`/clients/${id}`, body).then((r) => r.data.data),
  updateCreditLimit: (id: string, body: Record<string, unknown>) =>
    api.patch(`/clients/${id}/credit-limit`, body).then((r) => r.data.data),
  updateClientAutoApprove: (id: string, body: Record<string, unknown>) =>
    api.patch(`/clients/${id}/auto-approve`, body).then((r) => r.data.data),
  recordRepayment: (id: string, body: Record<string, unknown>) =>
    api.post(`/clients/${id}/repayment`, body).then((r) => r.data.data),
  getClientStatement: (id: string, params?: Record<string, unknown>) =>
    api.get(`/clients/${id}/statement`, { params }).then((r) => r.data),
  getMyWallet: () => api.get('/wallets/me').then((r) => r.data.data),

  // Ledger
  getTransactions: (params?: Record<string, unknown>) =>
    api.get('/ledger/transactions', { params }).then((r) => r.data),
  reverseTransaction: (id: string, reason: string) =>
    api.post(`/ledger/transactions/${id}/reverse`, { reason }).then((r) => r.data.data),

  // Deposits
  getDeposits: (params?: Record<string, unknown>) =>
    api.get('/deposits', { params }).then((r) => r.data),
  getDepositAccounts: () => api.get('/deposits/accounts').then((r) => r.data.data),
  recordDeposit: (body: Record<string, unknown>) =>
    api.post('/deposits', body).then((r) => r.data.data),

  // Bookings
  getBookings: (params?: Record<string, unknown>) =>
    api.get('/bookings', { params }).then((r) => r.data),
  createBooking: (body: Record<string, unknown>) =>
    api.post('/bookings', body).then((r) => r.data.data),
  reviewBooking: (id: string, body: Record<string, unknown>) =>
    api.post(`/bookings/${id}/review`, body).then((r) => r.data.data),
  approveBooking: (id: string, payload?: string | Record<string, unknown>) =>
    api
      .post(`/bookings/${id}/approve`, typeof payload === 'string' ? { note: payload } : payload || {})
      .then((r) => r.data.data),
  confirmBooking: (id: string, body: Record<string, unknown>) =>
    api.post(`/bookings/${id}/confirm`, body).then((r) => r.data.data),
  completeBooking: (id: string) =>
    api.post(`/bookings/${id}/complete`).then((r) => r.data.data),
  rejectBooking: (id: string, reason: string) =>
    api.post(`/bookings/${id}/reject`, { reason }).then((r) => r.data.data),
  cancelBooking: (id: string, reason: string) =>
    api.post(`/bookings/${id}/cancel`, { reason }).then((r) => r.data.data),

  // Booking Payments
  getBookingPayments: (params?: Record<string, unknown>) =>
    api.get('/booking-payments', { params }).then((r) => r.data),
  createBookingPayment: (body: Record<string, unknown>) =>
    api.post('/booking-payments', body).then((r) => r.data.data),
  updateBookingPaymentStatus: (id: string, body: Record<string, unknown>) =>
    api.patch(`/booking-payments/${id}/status`, body).then((r) => r.data.data),

  // Users & Roles (Admin)
  getRoles: () => api.get('/users/roles').then((r) => r.data.data),
  createRole: (body: Record<string, unknown>) =>
    api.post('/users/roles', body).then((r) => r.data.data),
  getUsers: (params?: Record<string, unknown>) =>
    api.get('/users', { params }).then((r) => r.data),
  createUser: (body: Record<string, unknown>) =>
    api.post('/users', body).then((r) => r.data.data),
  updateUser: (id: string, body: Record<string, unknown>) =>
    api.patch(`/users/${id}`, body).then((r) => r.data.data),
  resetUserPassword: (id: string, body: Record<string, unknown>) =>
    api.post(`/users/${id}/reset-password`, body).then((r) => r.data.data),
  getUserActivity: (id: string) =>
    api.get(`/users/${id}/activity`).then((r) => r.data.data),

  // Approvals
  getApprovalRequests: (params?: Record<string, unknown>) =>
    api.get('/approvals', { params }).then((r) => r.data),
  requestBalanceAdjustment: (body: Record<string, unknown>) =>
    api.post('/approvals/balance-adjustment', body).then((r) => r.data.data),
  directBalanceAdjustment: (body: Record<string, unknown>) =>
    api.post('/approvals/direct-balance-adjustment', body).then((r) => r.data.data),
  decideApprovalRequest: (id: string, body: Record<string, unknown>) =>
    api.post(`/approvals/${id}/decide`, body).then((r) => r.data.data),

  // Audit Logs, Notifications, Settings
  getAuditLogs: (params?: Record<string, unknown>) =>
    api.get('/audit-logs', { params }).then((r) => r.data),
  getNotifications: (params?: Record<string, unknown>) =>
    api.get('/notifications', { params }).then((r) => r.data),
  markNotificationRead: (id: string) =>
    api.patch(`/notifications/${id}/read`).then((r) => r.data.data),
  markAllNotificationsRead: () =>
    api.post('/notifications/read-all').then((r) => r.data.data),
  getSettings: () => api.get('/settings').then((r) => r.data.data),
  updateSettings: (body: Record<string, unknown>) =>
    api.patch('/settings', body).then((r) => r.data.data),
  getGoogleSheetsStatus: () => api.get('/google-sheets/status').then((r) => r.data.data),
  updateGoogleSheetsConfig: (body: Record<string, unknown>) =>
    api.patch('/google-sheets/config', body).then((r) => r.data.data),
  testGoogleSheetsConnection: () => api.post('/google-sheets/test').then((r) => r.data.data),
  syncAllGoogleSheets: () => api.post('/google-sheets/sync-all').then((r) => r.data.data),
  syncClientsGoogleSheets: () => api.post('/google-sheets/sync-clients').then((r) => r.data.data),

  // Reports & Reconciliation
  getReport: (reportType: string, params?: Record<string, unknown>) =>
    api.get(`/reports/${reportType}`, { params }).then((r) => r.data.data),
  getProfitAndLoss: (params?: Record<string, unknown>) =>
    api.get('/reports/profit-and-loss', { params }).then((r) => r.data.data),
  getReconciliations: (params?: Record<string, unknown>) =>
    api.get('/reconciliation', { params }).then((r) => r.data),
  runReconciliation: (body: Record<string, unknown>) =>
    api.post('/reconciliation', body).then((r) => r.data.data),
  getReconciliationById: (id: string) =>
    api.get(`/reconciliation/${id}`).then((r) => r.data.data)
};
