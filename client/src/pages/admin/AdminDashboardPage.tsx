import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Landmark,
  Wallet,
  CreditCard,
  CalendarCheck,
  ArrowDownToLine,
  Receipt,
  Clock
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';
import { crmApi } from '../../services/crmApi';
import { formatDateTime, formatINR } from '../../utils/format';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Primitives';
import { LoadingState, PageHeader, StatCard, StatusBadge } from '../../components/common/CommonComponents';

export function AdminDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: crmApi.getAdminDashboard
  });

  if (isLoading || !data) return <LoadingState label="Calculating financial dashboard..." />;

  const { stats, accountBalances, clientOverview, recentTransactions, monthlyAnalytics } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Financial Dashboard"
        description="Real-time company treasury, client prepaid liabilities, credit exposure, and operational metrics."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Company Funds"
          value={formatINR(stats.totalCompanyFundsMinor)}
          subtitle={`Bank: ${formatINR(stats.totalBankBalanceMinor)} · Cash: ${formatINR(stats.totalCashBalanceMinor)}`}
          icon={<Landmark className="h-5 w-5" />}
        />
        <StatCard
          title="Client Prepaid Balances"
          value={formatINR(stats.totalClientPrepaidMinor)}
          subtitle={`Active clients: ${stats.activeClientsCount}`}
          icon={<Wallet className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Client Receivables"
          value={formatINR(stats.totalClientReceivablesMinor)}
          subtitle={`Assigned Credit: ${formatINR(stats.totalAssignedCreditLimitMinor)}`}
          icon={<CreditCard className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          title="Pending Approvals"
          value={stats.pendingApprovals.total}
          subtitle={`Dep: ${stats.pendingApprovals.deposits} · Requests: ${stats.pendingApprovals.bookings}`}
          icon={<Clock className="h-5 w-5" />}
          tone="danger"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Requests"
          value={stats.totalBookings}
          subtitle={`Total Volume: ${formatINR(stats.totalBookingRevenueMinor)}`}
          icon={<CalendarCheck className="h-5 w-5" />}
        />
        <StatCard
          title="Booking Supplier Costs"
          value={formatINR(stats.totalBookingExpensesMinor)}
          icon={<Receipt className="h-5 w-5" />}
        />
        <StatCard
          title="Verified Deposits"
          value={formatINR(stats.totalDepositsMinor)}
          icon={<ArrowDownToLine className="h-5 w-5" />}
          tone="success"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Monthly Financial Analytics (INR)</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            {monthlyAnalytics.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                No posted monthly transactions yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyAnalytics}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="deposits" name="Deposits" fill="#15803D" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="bookings" name="Bookings" fill="#08732F" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account-Wise Balances</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {accountBalances.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active company accounts.</p>
            ) : (
              accountBalances.map((acc: any) => (
                <div key={acc._id} className="flex items-center justify-between border-b pb-2 last:border-0">
                  <div>
                    <p className="text-sm font-medium">{acc.accountName}</p>
                    <p className="text-xs text-muted-foreground">{acc.accountCode} · {acc.accountType}</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-[#08732F] dark:text-emerald-400">
                    {formatINR(acc.currentBalanceMinor)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Client Financial Overview</CardTitle>
          </CardHeader>
          <CardContent>
            {clientOverview.length === 0 ? (
              <p className="text-sm text-muted-foreground">No clients registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2">Client</th>
                      <th className="py-2">Prepaid</th>
                      <th className="py-2">Receivable</th>
                      <th className="py-2">Available Credit</th>
                      <th className="py-2">Credit Limit</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {clientOverview.map((c: any) => {
                      const availableCredit = Math.max(
                        0,
                        (c.assignedCreditLimitMinor || 0) - (c.outstandingReceivableMinor || 0)
                      );
                      return (
                        <tr key={c._id}>
                          <td className="py-2 font-medium">{c.clientName}</td>
                          <td className="py-2">{formatINR(c.prepaidBalanceMinor)}</td>
                          <td className="py-2">{formatINR(c.outstandingReceivableMinor)}</td>
                          <td className="py-2 font-semibold text-[#08732F] dark:text-emerald-400">
                            {formatINR(availableCredit)}
                          </td>
                          <td className="py-2 text-muted-foreground">{formatINR(c.assignedCreditLimitMinor)}</td>
                          <td className="py-2"><StatusBadge status={c.status} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Financial Transactions</CardTitle>
          </CardHeader>
          <CardContent>
            {recentTransactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No posted transactions yet.</p>
            ) : (
              <div className="space-y-2.5">
                {recentTransactions.map((tx: any) => (
                  <div key={tx._id} className="flex items-center justify-between border-b pb-2 text-xs last:border-0">
                    <div className="min-w-0 pr-2">
                      <p className="font-mono font-semibold">{tx.transactionNumber} · {tx.transactionType}</p>
                      <p className="truncate text-muted-foreground">{tx.description}</p>
                      <p className="text-[11px] text-muted-foreground">{formatDateTime(tx.transactionDate)}</p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">{formatINR(tx.totalDebitMinor)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
