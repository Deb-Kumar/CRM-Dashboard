import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Wallet, CreditCard, ShieldAlert, TrendingUp } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { formatDateTime, formatINR } from '../../utils/format';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Primitives';
import { DataTable, LoadingState, PageHeader, StatCard } from '../../components/common/CommonComponents';

export function ClientWalletPage() {
  const { data: profileData, isLoading: walletLoading } = useQuery({
    queryKey: ['my-client-profile'],
    queryFn: crmApi.getMyClientProfile
  });

  const clientId = profileData?.client?._id;
  const { data: statementData, isLoading: stmtLoading } = useQuery({
    queryKey: ['my-wallet-statement', clientId],
    queryFn: () => crmApi.getClientStatement(clientId!, { limit: 30 }),
    enabled: !!clientId
  });

  if (walletLoading || !profileData) return <LoadingState />;

  const w = profileData.wallet;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Wallet & Credit Line"
        description="Real-time prepaid balance, credit limit, spending power, and individual debit/credit entries."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Current Prepaid Balance" value={formatINR(w.prepaidBalanceMinor)} icon={<Wallet className="h-5 w-5" />} tone="success" />
        <StatCard title="Assigned Credit Limit" value={formatINR(w.assignedCreditLimitMinor)} icon={<CreditCard className="h-5 w-5" />} />
        <StatCard title="Available Credit" value={formatINR(w.availableCreditMinor)} subtitle={`Outstanding: ${formatINR(w.outstandingReceivableMinor)}`} icon={<TrendingUp className="h-5 w-5" />} />
        <StatCard title="Total Spending Power" value={formatINR(w.totalAvailableSpendingPowerMinor)} subtitle={`Reserved holds: ${formatINR(w.reservedAmountMinor)}`} icon={<ShieldAlert className="h-5 w-5" />} tone="warning" />
      </div>

      <Card>
        <CardHeader><CardTitle>Wallet Debit & Credit Entries</CardTitle></CardHeader>
        <CardContent>
          <DataTable
            isLoading={stmtLoading}
            data={statementData?.data || []}
            keyExtractor={(e: any) => e._id}
            emptyTitle="No wallet entries yet"
            columns={[
              { key: 'date', header: 'Date', render: (e: any) => formatDateTime(e.transactionDate) },
              { key: 'txn', header: 'Txn #', render: (e: any) => <span className="font-mono text-xs">{e.transactionId?.transactionNumber}</span> },
              { key: 'bucket', header: 'Ledger Bucket', render: (e: any) => e.coaCode === '2100' ? 'Prepaid Wallet' : 'Credit Receivable' },
              { key: 'desc', header: 'Description', render: (e: any) => e.description },
              { key: 'dr', header: 'Debit', render: (e: any) => e.debitMinor > 0 ? formatINR(e.debitMinor) : '—' },
              { key: 'cr', header: 'Credit', render: (e: any) => e.creditMinor > 0 ? formatINR(e.creditMinor) : '—' }
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}
