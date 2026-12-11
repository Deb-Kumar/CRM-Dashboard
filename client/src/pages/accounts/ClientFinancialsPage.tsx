import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, FileEdit, FileText, Zap } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR, majorToMinor } from '../../utils/format';
import { Badge, Button, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import { DataTable, PageHeader, StatusBadge } from '../../components/common/CommonComponents';

export function ClientFinancialsPage() {
  const { hasPermission } = useAuth();
  const canConfigureAutoApprove = hasPermission('clients:auto_approve_config');
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [repayClient, setRepayClient] = useState<any>(null);
  const [repayAccountId, setRepayAccountId] = useState('');
  const [repayAmountMajor, setRepayAmountMajor] = useState('');
  const [repayRef, setRepayRef] = useState('');

  const [adjClient, setAdjClient] = useState<any>(null);
  const [adjForm, setAdjForm] = useState({
    targetWallet: 'PREPAID',
    direction: 'CREDIT',
    amountMajor: '',
    reason: ''
  });

  const [statementClientId, setStatementClientId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['clients', search, page],
    queryFn: () => crmApi.getClients({ search: search || undefined, page, limit: 15 })
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['company-accounts'],
    queryFn: () => crmApi.getCompanyAccounts({ status: 'ACTIVE' })
  });

  const { data: statementData, isLoading: statementLoading } = useQuery({
    queryKey: ['client-statement-modal', statementClientId],
    queryFn: () => crmApi.getClientStatement(statementClientId!, { limit: 25 }),
    enabled: !!statementClientId
  });

  const repayMutation = useMutation({
    mutationFn: () =>
      crmApi.recordRepayment(repayClient._id, {
        companyAccountId: repayAccountId,
        amountMinor: majorToMinor(repayAmountMajor),
        paymentReference: repayRef
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Client repayment posted to ledger' });
      qc.invalidateQueries({ queryKey: ['clients'] });
      setRepayClient(null);
      setRepayAmountMajor('');
      setRepayRef('');
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const adjMutation = useMutation({
    mutationFn: () =>
      crmApi.requestBalanceAdjustment({
        clientId: adjClient._id,
        targetWallet: adjForm.targetWallet,
        direction: adjForm.direction,
        amountMinor: majorToMinor(adjForm.amountMajor),
        reason: adjForm.reason
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Adjustment request submitted for Admin approval' });
      setAdjClient(null);
      setAdjForm({ targetWallet: 'PREPAID', direction: 'CREDIT', amountMajor: '', reason: '' });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const autoApproveMutation = useMutation({
    mutationFn: (c: any) =>
      crmApi.updateClientAutoApprove(c._id, { autoApproveSpend: !c.autoApproveSpend }),
    onSuccess: (_data, c) => {
      toast({
        type: 'success',
        title: !c.autoApproveSpend ? 'Auto-approve enabled' : 'Auto-approve disabled',
        message: `${c.clientName} spend requests will now ${!c.autoApproveSpend ? 'auto-approve below Admin threshold' : 'require manual approval'}.`
      });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['client-statement'] });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Financial Management"
        description="Monitor client prepaid balances, credit exposure, record repayments, and request adjustments."
        actions={
          <Input
            className="w-56"
            placeholder="Search clients..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        }
      />

      <DataTable
        isLoading={isLoading}
        data={data?.data || []}
        meta={data?.meta}
        onPageChange={setPage}
        keyExtractor={(c: any) => c._id}
        columns={[
          { key: 'code', header: 'ID', render: (c: any) => <span className="font-mono text-xs">{c.clientCode}</span> },
          { key: 'name', header: 'Client', render: (c: any) => <span className="font-medium">{c.clientName}</span> },
          { key: 'prepaid', header: 'Prepaid', render: (c: any) => formatINR(c.wallet?.prepaidBalanceMinor) },
          { key: 'limit', header: 'Credit Limit', render: (c: any) => formatINR(c.assignedCreditLimitMinor) },
          { key: 'rec', header: 'Receivable', render: (c: any) => formatINR(c.wallet?.outstandingReceivableMinor) },
          { key: 'status', header: 'Status', render: (c: any) => <StatusBadge status={c.status} /> },
          {
            key: 'autoApprove',
            header: 'Auto-Approve Spend',
            render: (c: any) => (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={c.autoApproveSpend ? 'success' : 'secondary'}>
                  {c.autoApproveSpend ? 'Auto-Approved' : 'Manual Approval'}
                </Badge>
                {canConfigureAutoApprove ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={autoApproveMutation.isPending}
                    className={
                      c.autoApproveSpend
                        ? 'border-[#F58220]/40 bg-[#F58220]/10 text-[#C25E08] hover:bg-[#F58220] hover:text-white dark:text-amber-300'
                        : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                    }
                    onClick={() => autoApproveMutation.mutate(c)}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {c.autoApproveSpend ? 'Disable' : 'Enable'}
                  </Button>
                ) : (
                  <span
                    className="text-[11px] text-muted-foreground"
                    title="Requires clients:auto_approve_config permission granted by Admin"
                  >
                    Locked by Admin
                  </span>
                )}
              </div>
            )
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (c: any) => (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setStatementClientId(c._id)}>
                  <FileText className="h-3.5 w-3.5" />
                  Statement
                </Button>
                <Button size="sm" onClick={() => setRepayClient(c)}>
                  <Banknote className="h-3.5 w-3.5" />
                  Repayment
                </Button>
                <Button size="sm" variant="outline" onClick={() => setAdjClient(c)}>
                  <FileEdit className="h-3.5 w-3.5" />
                  Request Adj
                </Button>
              </div>
            )
          }
        ]}
      />

      <Modal open={!!repayClient} onClose={() => setRepayClient(null)} title={`Record Repayment — ${repayClient?.clientName}`}>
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
            <Input required value={repayRef} onChange={(e) => setRepayRef(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRepayClient(null)}>Cancel</Button>
            <Button type="submit" disabled={repayMutation.isPending}>Post Repayment</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!adjClient} onClose={() => setAdjClient(null)} title={`Request Exceptional Adjustment — ${adjClient?.clientName}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Wallet</Label>
              <Select value={adjForm.targetWallet} onChange={(e) => setAdjForm({ ...adjForm, targetWallet: e.target.value })}>
                <option value="PREPAID">Prepaid</option>
                <option value="RECEIVABLE">Receivable</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Direction</Label>
              <Select value={adjForm.direction} onChange={(e) => setAdjForm({ ...adjForm, direction: e.target.value })}>
                <option value="CREDIT">Credit</option>
                <option value="DEBIT">Debit</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Amount (INR)</Label>
            <Input type="number" step="0.01" min="1" required value={adjForm.amountMajor} onChange={(e) => setAdjForm({ ...adjForm, amountMajor: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Justification Reason</Label>
            <Input required minLength={3} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdjClient(null)}>Cancel</Button>
            <Button type="submit" disabled={adjMutation.isPending}>Submit to Admin</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!statementClientId} onClose={() => setStatementClientId(null)} title="Client Statement" maxWidth="max-w-3xl">
        <DataTable
          isLoading={statementLoading}
          data={statementData?.data || []}
          keyExtractor={(e: any) => e._id}
          columns={[
            { key: 'date', header: 'Date', render: (e: any) => formatDateTime(e.transactionDate) },
            { key: 'desc', header: 'Description', render: (e: any) => e.description },
            { key: 'dr', header: 'Debit', render: (e: any) => e.debitMinor > 0 ? formatINR(e.debitMinor) : '—' },
            { key: 'cr', header: 'Credit', render: (e: any) => e.creditMinor > 0 ? formatINR(e.creditMinor) : '—' }
          ]}
        />
      </Modal>
    </div>
  );
}
