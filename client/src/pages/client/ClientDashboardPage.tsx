import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Wallet, CreditCard, ShieldCheck, CalendarCheck, Send, ArrowDownToLine } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { formatDateTime, formatINR } from '../../utils/format';
import { Button, Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Primitives';
import { LoadingState, PageHeader, StatCard } from '../../components/common/CommonComponents';

export function ClientDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['client-dashboard'],
    queryFn: crmApi.getClientDashboard
  });

  if (isLoading || !data) return <LoadingState label="Loading your financial portal..." />;

  const { stats, recentTransactions } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Dashboard"
        description="Your real-time prepaid balance, credit line, booking summary, and recent ledger activity."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/client/deposits?new=1">
              <Button variant="accent" size="sm">
                <ArrowDownToLine className="h-4 w-4" />
                Make Deposit
              </Button>
            </Link>
            <Link to="/client/spend-request">
              <Button size="sm">
                <Send className="h-4 w-4" />
                Use Funds
              </Button>
            </Link>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Available Prepaid Balance"
          value={formatINR(stats.availablePrepaidMinor)}
          icon={<Wallet className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Assigned Credit Limit"
          value={formatINR(stats.assignedCreditLimitMinor)}
          subtitle={`Available Credit: ${formatINR(stats.availableCreditMinor)}`}
          icon={<CreditCard className="h-5 w-5" />}
        />
        <StatCard
          title="Outstanding Amount"
          value={formatINR(stats.outstandingReceivableMinor)}
          subtitle={`Reserved holds: ${formatINR(stats.reservedAmountMinor)}`}
          icon={<ShieldCheck className="h-5 w-5" />}
          tone={stats.outstandingReceivableMinor > 0 ? 'warning' : 'default'}
        />
        <StatCard
          title="Total Bookings"
          value={stats.totalBookings}
          subtitle={`Confirmed: ${stats.confirmedBookings} · Pending: ${stats.pendingBookings}`}
          icon={<CalendarCheck className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          title="Total Available Spending Power"
          value={formatINR(stats.totalAvailableSpendingPowerMinor)}
          subtitle="Prepaid + Available Credit - Active Reservations"
          icon={<Wallet className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Total Amount Used on Bookings"
          value={formatINR(stats.totalAmountUsedMinor)}
          icon={<CalendarCheck className="h-5 w-5" />}
        />
      </div>

      <Card>
        <CardHeader><CardTitle>Recent Wallet & Booking Transactions</CardTitle></CardHeader>
        <CardContent>
          {recentTransactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No posted transactions yet.</p>
          ) : (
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
