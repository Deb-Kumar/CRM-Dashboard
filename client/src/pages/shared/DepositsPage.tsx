import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR, majorToMinor } from '../../utils/format';
import { Button, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import { DataTable, PageHeader, StatusBadge } from '../../components/common/CommonComponents';

export function DepositsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    clientId: '',
    companyAccountId: '',
    amountMajor: '',
    paymentMethod: 'NEFT',
    paymentReference: '',
    notes: ''
  });

  const { data, isLoading } = useQuery({
    queryKey: ['deposits', page],
    queryFn: () => crmApi.getDeposits({ page, limit: 15 })
  });

  const { data: clientsData } = useQuery({
    queryKey: ['clients-deposit-select'],
    queryFn: () => crmApi.getClients({ status: 'ACTIVE', limit: 100 })
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['company-accounts'],
    queryFn: () => crmApi.getCompanyAccounts({ status: 'ACTIVE' })
  });

  const clients: any[] = clientsData?.data || [];

  const recordMutation = useMutation({
    mutationFn: () =>
      crmApi.recordDeposit({
        clientId: form.clientId,
        companyAccountId: form.companyAccountId,
        amountMinor: majorToMinor(form.amountMajor),
        paymentMethod: form.paymentMethod,
        paymentReference: form.paymentReference,
        notes: form.notes || undefined
      }),
    onSuccess: (res) => {
      const b = res.breakdown;
      const detailMsg =
        b && b.receivableSettledMinor > 0
          ? `Settled ${formatINR(b.receivableSettledMinor)} receivable and credited ${formatINR(b.prepaidCreditedMinor)} to prepaid.`
          : 'Credited to client prepaid wallet and receiving company account.';
      toast({
        type: 'success',
        title: `Deposit ${res.deposit?.depositCode || ''} recorded`,
        message: detailMsg
      });
      qc.invalidateQueries({ queryKey: ['deposits'] });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['accounts-dashboard'] });
      setOpen(false);
      setForm({
        clientId: '',
        companyAccountId: accounts[0]?._id || '',
        amountMajor: '',
        paymentMethod: 'NEFT',
        paymentReference: '',
        notes: ''
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Deposit failed', message: extractErrorMessage(err) })
  });

  const openModal = () => {
    setForm((prev) => ({
      ...prev,
      companyAccountId: prev.companyAccountId || accounts[0]?._id || ''
    }));
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Deposits"
        description="Record verified client prepaid deposits directly into company accounts."
        actions={
          <Button onClick={openModal}>
            <Plus className="h-4 w-4" />
            Record Deposit
          </Button>
        }
      />

      <DataTable
        isLoading={isLoading}
        data={data?.data || []}
        meta={data?.meta}
        onPageChange={setPage}
        keyExtractor={(d: any) => d._id}
        emptyTitle="No deposits recorded"
        columns={[
          { key: 'code', header: 'Code', render: (d: any) => <span className="font-mono text-xs">{d.depositCode}</span> },
          {
            key: 'client',
            header: 'Client',
            render: (d: any) => (
              <div>
                <div className="font-medium">{d.clientId?.clientName}</div>
                <div className="text-xs text-muted-foreground">{d.clientId?.clientCode}</div>
              </div>
            )
          },
          { key: 'amount', header: 'Amount', render: (d: any) => <span className="font-semibold">{formatINR(d.amountMinor)}</span> },
          {
            key: 'method',
            header: 'Method & Ref',
            render: (d: any) => (
              <div>
                <div className="text-xs font-medium">{d.paymentMethod}</div>
                <div className="font-mono text-xs text-muted-foreground">{d.paymentReference}</div>
              </div>
            )
          },
          { key: 'acc', header: 'Receiving Account', render: (d: any) => d.companyAccountId?.accountName || '—' },
          { key: 'status', header: 'Status', render: (d: any) => <StatusBadge status={d.status} /> },
          { key: 'date', header: 'Recorded', render: (d: any) => formatDateTime(d.approvedAt || d.createdAt) }
        ]}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Record Client Deposit">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Client</Label>
            <Select required value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })}>
              <option value="">Select client...</option>
              {clients.map((c: any) => (
                <option key={c._id} value={c._id}>
                  {c.clientCode} — {c.clientName}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Receiving Company Account</Label>
            <Select
              required
              value={form.companyAccountId}
              onChange={(e) => setForm({ ...form, companyAccountId: e.target.value })}
            >
              <option value="">Select receiving account...</option>
              {accounts.map((a: any) => (
                <option key={a._id} value={a._id}>
                  {a.accountCode} — {a.accountName} ({formatINR(a.currentBalanceMinor)})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Amount (INR)</Label>
              <Input
                type="number"
                step="0.01"
                min="1"
                required
                value={form.amountMajor}
                onChange={(e) => setForm({ ...form, amountMajor: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
              >
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="UPI">UPI</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Transaction / UTR Reference</Label>
            <Input
              required
              minLength={2}
              value={form.paymentReference}
              onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
              placeholder="UTR / Ref #"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Notes (optional)</Label>
            <Input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional remark"
            />
          </div>

          <p className="rounded-lg border border-[#08732F]/20 bg-[#F2F5F1]/80 dark:bg-muted/30 p-2.5 text-[11px] text-muted-foreground">
            Any outstanding client receivable is settled first; the remaining amount is credited to the client&apos;s prepaid balance.
          </p>

          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={recordMutation.isPending}>
              {recordMutation.isPending ? 'Recording...' : 'Record & Credit Wallet'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
