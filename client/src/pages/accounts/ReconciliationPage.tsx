import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDate, formatINR, majorToMinor } from '../../utils/format';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import { DataTable, PageHeader, StatusBadge } from '../../components/common/CommonComponents';

interface StatementLineDraft {
  statementDate: string;
  statementRef: string;
  description: string;
  amountMajor: string;
  direction: 'CREDIT' | 'DEBIT';
}

export function ReconciliationPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);

  const [companyAccountId, setCompanyAccountId] = useState('');
  const [periodStart, setPeriodStart] = useState(today);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [statementOpeningMajor, setStatementOpeningMajor] = useState('0');
  const [statementClosingMajor, setStatementClosingMajor] = useState('0');
  const [lines, setLines] = useState<StatementLineDraft[]>([
    { statementDate: today, statementRef: '', description: '', amountMajor: '', direction: 'CREDIT' }
  ]);
  const [detailRec, setDetailRec] = useState<any>(null);

  const { data: accounts = [] } = useQuery({
    queryKey: ['company-accounts'],
    queryFn: () => crmApi.getCompanyAccounts()
  });

  const { data: recData, isLoading } = useQuery({
    queryKey: ['reconciliations'],
    queryFn: () => crmApi.getReconciliations({ limit: 20 })
  });

  const runMutation = useMutation({
    mutationFn: () =>
      crmApi.runReconciliation({
        companyAccountId,
        periodStart,
        periodEnd,
        statementOpeningMinor: majorToMinor(statementOpeningMajor),
        statementClosingMinor: majorToMinor(statementClosingMajor),
        statementLines: lines
          .filter((l) => l.description && Number(l.amountMajor) > 0)
          .map((l) => ({
            statementDate: l.statementDate,
            statementRef: l.statementRef || undefined,
            description: l.description,
            statementAmountMinor: majorToMinor(l.amountMajor),
            direction: l.direction
          }))
      }),
    onSuccess: (rec) => {
      toast({
        type: rec.status === 'RECONCILED' ? 'success' : 'info',
        title: `Reconciliation ${rec.reconciliationCode}: ${rec.status}`
      });
      qc.invalidateQueries({ queryKey: ['reconciliations'] });
      setDetailRec(rec);
    },
    onError: (err) => toast({ type: 'error', title: 'Reconciliation failed', message: extractErrorMessage(err) })
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bank Statement Reconciliation"
        description="Compare manually entered bank statement lines against posted system ledger entries."
      />

      <Card>
        <CardHeader><CardTitle>Run New Reconciliation</CardTitle></CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-5">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Company Account</Label>
                <Select required value={companyAccountId} onChange={(e) => setCompanyAccountId(e.target.value)}>
                  <option value="">Select account...</option>
                  {accounts.map((a: any) => (
                    <option key={a._id} value={a._id}>
                      {a.accountCode} - {a.accountName} ({formatINR(a.currentBalanceMinor)})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Period Start</Label>
                <Input type="date" required value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Period End</Label>
                <Input type="date" required value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Statement Closing (INR)</Label>
                <Input type="number" step="0.01" required value={statementClosingMajor} onChange={(e) => setStatementClosingMajor(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Bank Statement Lines</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setLines([
                      ...lines,
                      { statementDate: today, statementRef: '', description: '', amountMajor: '', direction: 'CREDIT' }
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line
                </Button>
              </div>

              {lines.map((line, idx) => (
                <div key={idx} className="grid gap-2 rounded-md border p-2.5 sm:grid-cols-6">
                  <Input
                    type="date"
                    value={line.statementDate}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].statementDate = e.target.value;
                      setLines(next);
                    }}
                  />
                  <Input
                    placeholder="Ref / UTR"
                    value={line.statementRef}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].statementRef = e.target.value;
                      setLines(next);
                    }}
                  />
                  <Input
                    className="sm:col-span-2"
                    placeholder="Bank narration"
                    value={line.description}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].description = e.target.value;
                      setLines(next);
                    }}
                  />
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Amount (INR)"
                    value={line.amountMajor}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx].amountMajor = e.target.value;
                      setLines(next);
                    }}
                  />
                  <div className="flex items-center gap-1">
                    <Select
                      value={line.direction}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx].direction = e.target.value as 'CREDIT' | 'DEBIT';
                        setLines(next);
                      }}
                    >
                      <option value="CREDIT">Credit (+)</option>
                      <option value="DEBIT">Debit (-)</option>
                    </Select>
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <Button type="submit" disabled={runMutation.isPending}>
              {runMutation.isPending ? 'Matching...' : 'Run Reconciliation'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <DataTable
        isLoading={isLoading}
        data={recData?.data || []}
        keyExtractor={(r: any) => r._id}
        emptyTitle="No reconciliation history"
        columns={[
          { key: 'code', header: 'Code', render: (r: any) => <span className="font-mono text-xs">{r.reconciliationCode}</span> },
          { key: 'acc', header: 'Account', render: (r: any) => r.companyAccountId?.accountName },
          { key: 'period', header: 'Period', render: (r: any) => `${formatDate(r.periodStart)} – ${formatDate(r.periodEnd)}` },
          { key: 'sys', header: 'System Closing', render: (r: any) => formatINR(r.systemClosingMinor) },
          { key: 'stmt', header: 'Statement Closing', render: (r: any) => formatINR(r.statementClosingMinor) },
          { key: 'diff', header: 'Difference', render: (r: any) => formatINR(r.differenceMinor) },
          { key: 'status', header: 'Status', render: (r: any) => <StatusBadge status={r.status} /> },
          {
            key: 'view',
            header: 'Inspect',
            render: (r: any) => (
              <Button size="sm" variant="outline" onClick={() => setDetailRec(r)}>
                <Eye className="h-3.5 w-3.5" />
                Details
              </Button>
            )
          }
        ]}
      />

      <Modal open={!!detailRec} onClose={() => setDetailRec(null)} title={`Reconciliation — ${detailRec?.reconciliationCode}`} maxWidth="max-w-3xl">
        <div className="mb-4 grid grid-cols-4 gap-2 text-xs">
          <div className="rounded border p-2">Matched: <strong>{detailRec?.summary?.matchedCount}</strong></div>
          <div className="rounded border p-2">Unmatched Bank: <strong>{detailRec?.summary?.unmatchedBankCount}</strong></div>
          <div className="rounded border p-2">Unmatched Ledger: <strong>{detailRec?.summary?.unmatchedLedgerCount}</strong></div>
          <div className="rounded border p-2">Difference: <strong>{formatINR(detailRec?.differenceMinor)}</strong></div>
        </div>
        <DataTable
          data={detailRec?.items || []}
          keyExtractor={(_, idx) => String(idx)}
          columns={[
            { key: 'desc', header: 'Description', render: (i: any) => i.description },
            { key: 'dir', header: 'Dir', render: (i: any) => i.direction },
            { key: 'stmt', header: 'Bank Amt', render: (i: any) => formatINR(i.statementAmountMinor) },
            { key: 'ledg', header: 'Ledger Amt', render: (i: any) => formatINR(i.ledgerAmountMinor) },
            { key: 'status', header: 'Match', render: (i: any) => <StatusBadge status={i.matchStatus} /> }
          ]}
        />
      </Modal>
    </div>
  );
}
