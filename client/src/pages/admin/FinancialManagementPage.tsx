import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Sliders, XCircle } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR, majorToMinor } from '../../utils/format';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import { DataTable, PageHeader, StatusBadge } from '../../components/common/CommonComponents';

export function FinancialManagementPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    clientId: '',
    targetWallet: 'PREPAID',
    direction: 'CREDIT',
    amountMajor: '',
    reason: ''
  });

  const { data: coa = [], isLoading: coaLoading } = useQuery({
    queryKey: ['coa'],
    queryFn: crmApi.getCoa
  });

  const { data: approvalsData, isLoading: appLoading } = useQuery({
    queryKey: ['approval-requests'],
    queryFn: () => crmApi.getApprovalRequests({ limit: 30 })
  });

  const { data: clientsData } = useQuery({
    queryKey: ['clients-mini'],
    queryFn: () => crmApi.getClients({ limit: 100 })
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      crmApi.decideApprovalRequest(id, { decision }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Approval decision recorded' });
      qc.invalidateQueries({ queryKey: ['approval-requests'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
    },
    onError: (err) => toast({ type: 'error', title: 'Decision error', message: extractErrorMessage(err) })
  });

  const adjMutation = useMutation({
    mutationFn: () =>
      crmApi.directBalanceAdjustment({
        clientId: adjForm.clientId,
        targetWallet: adjForm.targetWallet,
        direction: adjForm.direction,
        amountMinor: majorToMinor(adjForm.amountMajor),
        reason: adjForm.reason
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Manual balance adjustment posted to ledger' });
      qc.invalidateQueries({ queryKey: ['clients'] });
      setAdjOpen(false);
      setAdjForm({ clientId: '', targetWallet: 'PREPAID', direction: 'CREDIT', amountMajor: '', reason: '' });
    },
    onError: (err) => toast({ type: 'error', title: 'Adjustment failed', message: extractErrorMessage(err) })
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Management & Chart of Accounts"
        description="Manage maker-checker adjustment requests, manual ledger adjustments, and COA structure."
        actions={
          <Button onClick={() => setAdjOpen(true)}>
            <Sliders className="h-4 w-4" />
            Manual Balance Adjustment
          </Button>
        }
      />

      <Card>
        <CardHeader><CardTitle>Pending & Historical Approval Requests</CardTitle></CardHeader>
        <CardContent>
          <DataTable
            isLoading={appLoading}
            data={approvalsData?.data || []}
            keyExtractor={(a: any) => a._id}
            emptyTitle="No approval requests"
            columns={[
              { key: 'code', header: 'Request #', render: (a: any) => <span className="font-mono text-xs">{a.requestCode}</span> },
              { key: 'type', header: 'Type', render: (a: any) => a.requestType.replace(/_/g, ' ') },
              { key: 'client', header: 'Client', render: (a: any) => a.clientId?.clientName || '—' },
              { key: 'amt', header: 'Amount', render: (a: any) => formatINR(a.amountMinor) },
              { key: 'reason', header: 'Reason', render: (a: any) => a.reason },
              { key: 'maker', header: 'Maker', render: (a: any) => a.makerId?.name },
              { key: 'status', header: 'Status', render: (a: any) => <StatusBadge status={a.status} /> },
              { key: 'date', header: 'Created', render: (a: any) => formatDateTime(a.createdAt) },
              {
                key: 'actions',
                header: 'Decision',
                render: (a: any) =>
                  a.status === 'PENDING' ? (
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" onClick={() => decideMutation.mutate({ id: a._id, decision: 'APPROVED' })}>
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => decideMutation.mutate({ id: a._id, decision: 'REJECTED' })}>
                        <XCircle className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">{a.checkerId?.name || 'Decided'}</span>
                  )
              }
            ]}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Chart of Accounts</CardTitle></CardHeader>
        <CardContent>
          <DataTable
            isLoading={coaLoading}
            data={coa}
            keyExtractor={(c: any) => c._id}
            columns={[
              { key: 'code', header: 'Code', render: (c: any) => <span className="font-mono font-semibold">{c.code}</span> },
              { key: 'name', header: 'Account Name', render: (c: any) => c.name },
              { key: 'cat', header: 'Category', render: (c: any) => c.category },
              { key: 'norm', header: 'Normal Balance', render: (c: any) => c.normalBalance },
              { key: 'desc', header: 'Description', render: (c: any) => <span className="text-xs text-muted-foreground">{c.description}</span> }
            ]}
          />
        </CardContent>
      </Card>

      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Admin Exceptional Balance Adjustment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Client</Label>
            <Select required value={adjForm.clientId} onChange={(e) => setAdjForm({ ...adjForm, clientId: e.target.value })}>
              <option value="">Select client...</option>
              {(clientsData?.data || []).map((c: any) => (
                <option key={c._id} value={c._id}>{c.clientCode} - {c.clientName}</option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Target Sub-Ledger</Label>
              <Select value={adjForm.targetWallet} onChange={(e) => setAdjForm({ ...adjForm, targetWallet: e.target.value })}>
                <option value="PREPAID">Prepaid Wallet (2100)</option>
                <option value="RECEIVABLE">Client Receivable (1200)</option>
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
            <Label>Mandatory Audit Reason</Label>
            <Input required minLength={3} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAdjOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={adjMutation.isPending}>Post Adjustment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
