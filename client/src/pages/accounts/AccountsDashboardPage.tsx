import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Landmark,
  Wallet,
  CreditCard,
  ArrowDownToLine,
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
import { LoadingState, PageHeader, StatCard } from '../../components/common/CommonComponents';

export function AccountsDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['accounts-dashboard'],
    queryFn: crmApi.getAccountsDashboard
  });

  if (isLoading || !data) return <LoadingState label="Loading accounts workspace..." />;

  const { stats, accountBalances, recentTransactions, activityChart } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts Operations Dashboard"
        description="Daily deposits, fund requests, and pending verification queues."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Total Company Funds" value={formatINR(stats.totalCompanyFundsMinor)} icon={<Landmark className="h-5 w-5" />} />
        <StatCard title="Client Prepaid Balance" value={formatINR(stats.totalClientPrepaidMinor)} icon={<Wallet className="h-5 w-5" />} tone="success" />
        <StatCard title="Outstanding Client Credit" value={formatINR(stats.outstandingClientCreditMinor)} icon={<CreditCard className="h-5 w-5" />} tone="warning" />
        <StatCard
          title="Pending Queues"
          value={stats.pendingDepositsCount + stats.pendingBookingsCount}
          subtitle={`Dep: ${stats.pendingDepositsCount} · Requests: ${stats.pendingBookingsCount}`}
          icon={<Clock className="h-5 w-5" />}
          tone="danger"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard title="Today's Verified Deposits" value={formatINR(stats.todayDepositsMinor)} icon={<ArrowDownToLine className="h-5 w-5" />} tone="success" />
        <StatCard title="Today's Disbursements" value={formatINR(stats.todayBookingPaymentsMinor)} icon={<CreditCard className="h-5 w-5" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>14-Day Financial Activity (INR)</CardTitle></CardHeader>
          <CardContent className="h-72">
            {activityChart.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                No recent daily postings yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityChart}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="deposits" name="Deposits" fill="#15803D" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="payouts" name="Disbursements" fill="#08732F" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Account Balances</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {accountBalances.map((acc: any) => (
              <div key={acc._id} className="flex items-center justify-between border-b pb-2 last:border-0">
                <div>
                  <p className="text-sm font-medium">{acc.accountName}</p>
                  <p className="text-xs text-muted-foreground">{acc.accountCode} · {acc.accountType}</p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-[#08732F] dark:text-emerald-400">
                  {formatINR(acc.currentBalanceMinor)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Recent Posted Transactions</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2.5">
            {recentTransactions.map((tx: any) => (
              <div key={tx._id} className="flex items-center justify-between border-b pb-2 text-xs last:border-0">
                <div>
                  <p className="font-mono font-semibold">{tx.transactionNumber} · {tx.transactionType}</p>
                  <p className="text-muted-foreground">{tx.description}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums">{formatINR(tx.totalDebitMinor)}</p>
                  <p className="text-[11px] text-muted-foreground">{formatDateTime(tx.transactionDate)}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
