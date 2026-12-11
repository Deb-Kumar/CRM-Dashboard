import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR, majorToMinor } from '../../utils/format';
import { Button, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import { DataTable, PageHeader, StatusBadge } from '../../components/common/CommonComponents';

export function ClientDepositsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);

  const [form, setForm] = useState({
    companyAccountId: '',
    amountMajor: '',
    paymentMethod: 'UPI',
    paymentReference: '',
    notes: ''
  });

  const { data, isLoading } = useQuery({
    queryKey: ['my-deposits', page],
    queryFn: () => crmApi.getDeposits({ page, limit: 15 })
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['client-deposit-accounts'],
    queryFn: crmApi.getDepositAccounts
  });

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setForm((prev) => ({
        ...prev,
        companyAccountId: prev.companyAccountId || accounts[0]?._id || ''
      }));
      setOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, accounts]);

  const depositMutation = useMutation({
    mutationFn: () =>
      crmApi.recordDeposit({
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
          ? `Settled ${formatINR(b.receivableSettledMinor)} outstanding and credited ${formatINR(b.prepaidCreditedMinor)} to prepaid.`
          : 'Credited to your prepaid wallet.';
      toast({
        type: 'success',
        title: `Deposit ${res.deposit?.depositCode || ''} recorded`,
        message: detailMsg
      });
      qc.invalidateQueries({ queryKey: ['my-deposits'] });
      qc.invalidateQueries({ queryKey: ['my-wallet'] });
      qc.invalidateQueries({ queryKey: ['client-dashboard'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      setOpen(false);
      setForm({
        companyAccountId: accounts[0]?._id || '',
        amountMajor: '',
        paymentMethod: 'UPI',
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
        title="My Deposits"
        description="Deposit funds into your wallet. Outstanding receivables are settled automatically first."
        actions={
          <Button onClick={openModal}>
            <Plus className="h-4 w-4" />
            Make Deposit
          </Button>
        }
      />

      <DataTable
        isLoading={isLoading}
        data={data?.data || []}
        meta={data?.meta}
        onPageChange={setPage}
        keyExtractor={(d: any) => d._id}
        emptyTitle="No deposits recorded yet"
        columns={[
          { key: 'code', header: 'Deposit #', render: (d: any) => <span className="font-mono text-xs">{d.depositCode}</span> },
          { key: 'amt', header: 'Amount', render: (d: any) => <span className="font-semibold">{formatINR(d.amountMinor)}</span> },
          { key: 'method', header: 'Method', render: (d: any) => d.paymentMethod },
          { key: 'ref', header: 'Payment Reference', render: (d: any) => <span className="font-mono text-xs">{d.paymentReference}</span> },
          { key: 'acc', header: 'Account', render: (d: any) => d.companyAccountId?.accountName || '—' },
          { key: 'status', header: 'Status', render: (d: any) => <StatusBadge status={d.status} /> },
          { key: 'date', header: 'Credited', render: (d: any) => formatDateTime(d.approvedAt || d.createdAt) }
        ]}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Make a Deposit"
        description="Funds will settle any outstanding receivable first and credit the rest to your prepaid balance."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            depositMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Company Account</Label>
            <Select
              required
              value={form.companyAccountId}
              onChange={(e) => setForm({ ...form, companyAccountId: e.target.value })}
            >
              <option value="">Select company account...</option>
              {accounts.map((a: any) => (
                <option key={a._id} value={a._id}>
                  {a.accountCode} · {a.accountName} ({a.accountType})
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
                placeholder="e.g. 10000"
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
                <option value="UPI">UPI</option>
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Transaction / UTR Reference</Label>
            <Input
              required
              minLength={2}
              placeholder="e.g. UTR1234567890"
              value={form.paymentReference}
              onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Notes (optional)</Label>
            <Input
              placeholder="Optional remarks"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={depositMutation.isPending}>
              {depositMutation.isPending ? 'Processing...' : 'Submit Deposit'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
