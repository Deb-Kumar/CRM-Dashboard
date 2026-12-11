import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CreditCard, Wallet, Zap } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR, majorToMinor } from '../../utils/format';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import { DataTable, LoadingState, PageHeader, StatCard, StatusBadge } from '../../components/common/CommonComponents';

export function ClientDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [repayOpen, setRepayOpen] = useState(false);
  const [repayAccountId, setRepayAccountId] = useState('');
  const [repayAmountMajor, setRepayAmountMajor] = useState('');
  const [repayRef, setRepayRef] = useState('');

  const { data: statementData, isLoading } = useQuery({
    queryKey: ['client-statement', id],
    queryFn: () => crmApi.getClientStatement(id!, { limit: 30 }),
    enabled: !!id
  });

  const { data: bookingsData } = useQuery({
    queryKey: ['client-bookings', id],
    queryFn: () => crmApi.getBookings({ clientId: id, limit: 20 }),
    enabled: !!id
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['company-accounts'],
    queryFn: () => crmApi.getCompanyAccounts({ status: 'ACTIVE' })
  });

  const repayMutation = useMutation({
    mutationFn: () =>
      crmApi.recordRepayment(id!, {
        companyAccountId: repayAccountId,
        amountMinor: majorToMinor(repayAmountMajor),
        paymentReference: repayRef
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Client repayment posted to ledger' });
      qc.invalidateQueries({ queryKey: ['client-statement', id] });
      setRepayOpen(false);
      setRepayAmountMajor('');
      setRepayRef('');
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const autoApproveMutation = useMutation({
    mutationFn: () =>
      crmApi.updateClientAutoApprove(id!, { autoApproveSpend: !client?.autoApproveSpend }),
    onSuccess: () => {
      toast({
        type: 'success',
        title: !client?.autoApproveSpend ? 'Auto-approve enabled' : 'Auto-approve disabled'
      });
      qc.invalidateQueries({ queryKey: ['client-statement', id] });
      qc.invalidateQueries({ queryKey: ['clients'] });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  if (isLoading || !statementData) return <LoadingState />;

  const { client, wallet, data: entries } = statementData;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${client.clientName} (${client.clientCode})`}
        description={`${client.companyName || 'Individual'} · ${client.email} · ${client.phone}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={client.autoApproveSpend ? 'success' : 'secondary'}>
              {client.autoApproveSpend ? 'Auto-Approve: ON' : 'Auto-Approve: OFF'}
            </Badge>
            <Button
              variant="outline"
              disabled={autoApproveMutation.isPending}
              className={
                client.autoApproveSpend
                  ? 'border-[#F58220]/40 bg-[#F58220]/10 text-[#C25E08] hover:bg-[#F58220] hover:text-white dark:text-amber-300'
                  : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
              }
              onClick={() => autoApproveMutation.mutate()}
            >
              <Zap className="h-4 w-4" />
              {client.autoApproveSpend ? 'Disable Auto-Approve' : 'Enable Auto-Approve'}
            </Button>
            <Button onClick={() => setRepayOpen(true)}>
              <Banknote className="h-4 w-4" />
              Record Repayment
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Prepaid Balance" value={formatINR(wallet.prepaidBalanceMinor)} icon={<Wallet className="h-5 w-5" />} tone="success" />
        <StatCard title="Assigned Credit Limit" value={formatINR(wallet.assignedCreditLimitMinor)} icon={<CreditCard className="h-5 w-5" />} />
        <StatCard title="Outstanding Receivable" value={formatINR(wallet.outstandingReceivableMinor)} icon={<Banknote className="h-5 w-5" />} tone="danger" />
        <StatCard title="Available Spending Power" value={formatINR(wallet.totalAvailableSpendingPowerMinor)} subtitle={`Reserved: ${formatINR(wallet.reservedAmountMinor)}`} icon={<Wallet className="h-5 w-5" />} />
      </div>

      <Card>
        <CardHeader><CardTitle>Client Ledger Statement</CardTitle></CardHeader>
        <CardContent>
          <DataTable
            data={entries || []}
            keyExtractor={(e: any) => e._id}
            emptyTitle="No ledger entries for this client"
            columns={[
              { key: 'date', header: 'Date', render: (e: any) => formatDateTime(e.transactionDate) },
              { key: 'txn', header: 'Txn #', render: (e: any) => <span className="font-mono text-xs">{e.transactionId?.transactionNumber}</span> },
              { key: 'coa', header: 'Account', render: (e: any) => e.coaCode === '2100' ? 'Prepaid Wallet' : 'Credit Receivable' },
              { key: 'desc', header: 'Description', render: (e: any) => e.description },
              { key: 'dr', header: 'Debit', render: (e: any) => e.debitMinor > 0 ? formatINR(e.debitMinor) : '—' },
              { key: 'cr', header: 'Credit', render: (e: any) => e.creditMinor > 0 ? formatINR(e.creditMinor) : '—' }
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Booking History</CardTitle></CardHeader>
        <CardContent>
          <DataTable
            data={bookingsData?.data || []}
            keyExtractor={(b: any) => b._id}
            emptyTitle="No bookings for this client"
            columns={[
              { key: 'code', header: 'Booking #', render: (b: any) => <span className="font-mono text-xs">{b.bookingCode}</span> },
              { key: 'type', header: 'Type', render: (b: any) => b.bookingType },
              { key: 'amt', header: 'Charge', render: (b: any) => formatINR(b.clientChargeMinor) },
              { key: 'status', header: 'Booking Status', render: (b: any) => <StatusBadge status={b.bookingStatus} /> },
              { key: 'pstatus', header: 'Payment Status', render: (b: any) => <StatusBadge status={b.paymentStatus} /> },
              { key: 'date', header: 'Created', render: (b: any) => formatDateTime(b.createdAt) }
            ]}
          />
        </CardContent>
      </Card>

      <Modal open={repayOpen} onClose={() => setRepayOpen(false)} title="Record Client Repayment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            repayMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Receiving Company Account</Label>
            <Select required value={repayAccountId} onChange={(e) => setRepayAccountId(e.target.value)}>
              <option value="">Select account...</option>
              {accounts.map((a: any) => (
                <option key={a._id} value={a._id}>{a.accountCode} - {a.accountName}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Amount (INR)</Label>
            <Input type="number" step="0.01" min="1" required value={repayAmountMajor} onChange={(e) => setRepayAmountMajor(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Payment Reference</Label>
            <Input required value={repayRef} onChange={(e) => setRepayRef(e.target.value)} placeholder="UTR / Receipt #" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRepayOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={repayMutation.isPending}>Post Repayment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
