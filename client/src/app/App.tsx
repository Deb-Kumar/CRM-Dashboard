import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { ThemeProvider } from '../hooks/useTheme';
import { ToastProvider } from '../hooks/useToast';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { LoginPage } from '../pages/auth/LoginPage';
import { LoadingState } from '../components/common/CommonComponents';
import type { UserRole } from '../types';
import { isStaffRole } from '../types';

import { CompanyAccountsPage } from '../pages/shared/CompanyAccountsPage';
import { DepositsPage } from '../pages/shared/DepositsPage';
import { BookingsAndPaymentsPage } from '../pages/shared/BookingsAndPaymentsPage';
import { TransactionsPage } from '../pages/shared/TransactionsPage';
import { ReportsPage } from '../pages/shared/ReportsPage';
import { NotificationsPage } from '../pages/shared/NotificationsPage';
import { ProfilePage } from '../pages/shared/ProfilePage';

import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { AccountsUsersPage } from '../pages/admin/AccountsUsersPage';
import { ClientsPage } from '../pages/admin/ClientsPage';
import { ClientDetailsPage } from '../pages/admin/ClientDetailsPage';
import { FinancialManagementPage } from '../pages/admin/FinancialManagementPage';
import { AuditLogsPage } from '../pages/admin/AuditLogsPage';
import { SettingsPage } from '../pages/admin/SettingsPage';

import { AccountsDashboardPage } from '../pages/accounts/AccountsDashboardPage';
import { ClientFinancialsPage } from '../pages/accounts/ClientFinancialsPage';
import { ReconciliationPage } from '../pages/accounts/ReconciliationPage';

import { ClientDashboardPage } from '../pages/client/ClientDashboardPage';
import { ClientWalletPage } from '../pages/client/ClientWalletPage';
import { SpendRequestPage } from '../pages/client/SpendRequestPage';
import { MyBookingsPage } from '../pages/client/MyBookingsPage';
import { ClientDepositsPage } from '../pages/client/ClientDepositsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: true,
      refetchInterval: 2000,
      refetchIntervalInBackground: false
    }
  }
});

function RoleGuard({ allowedRoles, children }: { allowedRoles: UserRole[]; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Checking session..." />;
  if (!user) return <Navigate to="/login" replace />;
  const isAllowed =
    allowedRoles.includes(user.role) ||
    (allowedRoles.includes('ACCOUNTS') && isStaffRole(user.role));
  if (!isAllowed) {
    const fallback =
      user.role === 'ADMIN'
        ? '/admin/dashboard'
        : isStaffRole(user.role)
          ? '/accounts/dashboard'
          : '/client/dashboard';
    return <Navigate to={fallback} replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Loading workspace..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
  if (isStaffRole(user.role)) return <Navigate to="/accounts/dashboard" replace />;
  return <Navigate to="/client/dashboard" replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/" element={<HomeRedirect />} />

                {/* ADMIN PORTAL (15 pages + notifications) */}
                <Route
                  path="/admin"
                  element={
                    <RoleGuard allowedRoles={['ADMIN']}>
                      <DashboardLayout />
                    </RoleGuard>
                  }
                >
                  <Route path="dashboard" element={<AdminDashboardPage />} />
                  <Route path="company-accounts" element={<CompanyAccountsPage />} />
                  <Route path="accounts-users" element={<AccountsUsersPage />} />
                  <Route path="clients" element={<ClientsPage />} />
                  <Route path="clients/:id" element={<ClientDetailsPage />} />
                  <Route path="financials" element={<FinancialManagementPage />} />
                  <Route path="bookings" element={<BookingsAndPaymentsPage defaultTab="bookings" />} />
                  <Route path="transactions" element={<TransactionsPage />} />
                  <Route path="deposits" element={<DepositsPage />} />
                  <Route path="payments" element={<Navigate to="/admin/bookings" replace />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="audit-logs" element={<AuditLogsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                </Route>

                {/* ACCOUNTS PORTAL (11 pages + notifications) */}
                <Route
                  path="/accounts"
                  element={
                    <RoleGuard allowedRoles={['ACCOUNTS']}>
                      <DashboardLayout />
                    </RoleGuard>
                  }
                >
                  <Route path="dashboard" element={<AccountsDashboardPage />} />
                  <Route path="company-accounts" element={<CompanyAccountsPage />} />
                  <Route path="deposits" element={<DepositsPage />} />
                  <Route path="client-financials" element={<ClientFinancialsPage />} />
                  <Route path="booking-payments" element={<BookingsAndPaymentsPage defaultTab="bookings" />} />
                  <Route path="transactions" element={<TransactionsPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="reconciliation" element={<ReconciliationPage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                </Route>

                {/* CLIENT PORTAL (9 pages + notifications) */}
                <Route
                  path="/client"
                  element={
                    <RoleGuard allowedRoles={['CLIENT']}>
                      <DashboardLayout />
                    </RoleGuard>
                  }
                >
                  <Route path="dashboard" element={<ClientDashboardPage />} />
                  <Route path="wallet" element={<ClientWalletPage />} />
                  <Route path="spend-request" element={<SpendRequestPage />} />
                  <Route path="hotel-booking" element={<Navigate to="/client/spend-request" replace />} />
                  <Route path="flight-booking" element={<Navigate to="/client/spend-request" replace />} />
                  <Route path="bookings" element={<MyBookingsPage />} />
                  <Route path="deposits" element={<ClientDepositsPage />} />
                  <Route path="transactions" element={<TransactionsPage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                </Route>

                <Route path="*" element={<HomeRedirect />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
