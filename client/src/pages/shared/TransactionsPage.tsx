import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  RotateCcw,
  Search,
  X
} from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { downloadReportFile } from '../../utils/download';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { formatDate, formatINR } from '../../utils/format';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Modal,
  Select
} from '../../components/ui/Primitives';
import {
  DataTable,
  PageHeader,
  StatCard,
  StatusBadge
} from '../../components/common/CommonComponents';

const TYPE_LABELS: Record<string, string> = {
  OPENING_BALANCE: 'Opening Balance',
  DEPOSIT: 'Client Deposit',
  BOOKING_CHARGE: 'Booking Charge',
  SUPPLIER_PAYMENT: 'Supplier Payout',
  CLIENT_REPAYMENT: 'Client Repayment',
  ACCOUNT_TRANSFER: 'Account Transfer',
  ADJUSTMENT: 'Adjustment',
  REVERSAL: 'Reversal'
};

function formatTimeOnly(dateStr?: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function formatReferenceDisplay(ref?: string): string {
  if (!ref) return '—';
  // Shorten raw 24-char Mongo ObjectId references while preserving human codes like DEP-000001
  if (/^[a-f0-9]{24}$/i.test(ref)) {
    return `#${ref.slice(-6).toUpperCase()}`;
  }
  return ref;
}

export function TransactionsPage() {
  const { user, hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'ADMIN';
  const isClient = user?.role === 'CLIENT';
  const canExport = isClient || isAdmin || hasPermission('reports:export');

  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchRef, setSearchRef] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [detailTxn, setDetailTxn] = useState<any>(null);
  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [reverseReason, setReverseReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['transactions', typeFilter, statusFilter, searchRef, startDate, endDate, page],
    queryFn: () =>
      crmApi.getTransactions({
        transactionType: typeFilter || undefined,
        status: statusFilter || undefined,
        referenceId: searchRef.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit: 15
      })
  });

  const transactions = data?.data || [];

  const summary = useMemo(() => {
    const totalCount = data?.meta?.total ?? transactions.length;
    const postedVolume = transactions
      .filter((t: any) => t.status === 'POSTED')
      .reduce((acc: number, t: any) => acc + (t.totalDebitMinor || 0), 0);
    const reversedCount = transactions.filter((t: any) => t.status === 'REVERSED').length;
    return { totalCount, postedVolume, reversedCount };
  }, [data, transactions]);

  const hasActiveFilters = Boolean(typeFilter || statusFilter || searchRef || startDate || endDate);

  const clearFilters = () => {
    setTypeFilter('');
    setStatusFilter('');
    setSearchRef('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const reverseMutation = useMutation({
    mutationFn: () => crmApi.reverseTransaction(reverseTarget._id, reverseReason),
    onSuccess: () => {
      toast({ type: 'success', title: 'Reversal transaction posted to ledger' });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
      setReverseTarget(null);
      setReverseReason('');
    },
    onError: (err) =>
      toast({ type: 'error', title: 'Reversal failed', message: extractErrorMessage(err) })
  });

  const handleExport = async (format: 'csv' | 'pdf') => {
    try {
      const reportType = isClient ? 'client-statement' : 'daily-transactions';
      await downloadReportFile(reportType, format, {
        transactionType: typeFilter || undefined,
        status: statusFilter || undefined,
        referenceId: searchRef.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined
      });
      toast({ type: 'success', title: `Exported ${format.toUpperCase()} statement` });
    } catch (err) {
      toast({ type: 'error', title: 'Export failed', message: extractErrorMessage(err) });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Ledger Transactions"
        description={
          isClient
            ? 'Your verified deposits, fund requests, and repayments.'
            : 'Immutable double-entry journal transactions with balanced debit and credit legs.'
        }
        actions={
          canExport ? (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => handleExport('csv')}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
              <Button size="sm" variant="accent" onClick={() => handleExport('pdf')}>
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Matching Transactions"
          value={summary.totalCount}
          subtitle={hasActiveFilters ? 'Filtered ledger records' : 'Total posted journal records'}
          icon={<ArrowLeftRight className="h-5 w-5" />}
        />
        <StatCard
          title="Page Posted Volume"
          value={formatINR(summary.postedVolume)}
          subtitle="Balanced total (Debits = Credits)"
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Reversed on Page"
          value={summary.reversedCount}
          subtitle="Immutable audit reversals"
          icon={<RotateCcw className="h-5 w-5" />}
          tone={summary.reversedCount > 0 ? 'warning' : 'default'}
        />
      </div>

      {/* Filter Toolbar Card */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Search className="h-3 w-3" />
                Reference
              </Label>
              <Input
                placeholder="Search e.g. DEP-000001, BK-000001..."
                value={searchRef}
                onChange={(e) => {
                  setSearchRef(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="w-44 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Filter className="h-3 w-3" />
                Type
              </Label>
              <Select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Types</option>
                <option value="OPENING_BALANCE">Opening Balance</option>
                <option value="DEPOSIT">Client Deposit</option>
                <option value="BOOKING_CHARGE">Booking Charge</option>
                <option value="SUPPLIER_PAYMENT">Supplier Payout</option>
                <option value="CLIENT_REPAYMENT">Client Repayment</option>
                <option value="ACCOUNT_TRANSFER">Account Transfer</option>
                <option value="ADJUSTMENT">Adjustment</option>
                <option value="REVERSAL">Reversal</option>
              </Select>
            </div>

            <div className="w-36 space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Status
              </Label>
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="POSTED">Posted</option>
                <option value="REVERSED">Reversed</option>
              </Select>
            </div>

            <div className="w-36 space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                From Date
              </Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="w-36 space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                To Date
              </Label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                <X className="h-3.5 w-3.5" />
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Transactions Table */}
      <DataTable
        isLoading={isLoading}
        data={transactions}
        meta={data?.meta}
        onPageChange={setPage}
        keyExtractor={(t: any) => t._id}
        emptyTitle="No ledger transactions"
        emptyDescription="Try clearing filters or posting a deposit, booking, or transfer."
        columns={[
          {
            key: 'num',
            header: 'Txn #',
            className: 'whitespace-nowrap',
            render: (t: any) => (
              <button
                type="button"
                onClick={() => setDetailTxn(t)}
                className="font-mono text-xs font-semibold text-[#08732F] dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                {t.transactionNumber}
              </button>
            )
          },
          {
            key: 'date',
            header: 'Date',
            className: 'whitespace-nowrap',
            render: (t: any) => (
              <div className="whitespace-nowrap">
                <div className="text-xs font-medium text-foreground">{formatDate(t.transactionDate)}</div>
                <div className="text-[11px] text-muted-foreground">{formatTimeOnly(t.transactionDate)}</div>
              </div>
            )
          },
          {
            key: 'type',
            header: 'Type',
            className: 'whitespace-nowrap',
            render: (t: any) => (
              <Badge variant="outline" className="whitespace-nowrap font-medium">
                {TYPE_LABELS[t.transactionType] || t.transactionType.replace(/_/g, ' ')}
              </Badge>
            )
          },
          {
            key: 'ref',
            header: 'Reference',
            className: 'whitespace-nowrap',
            render: (t: any) => (
              <span
                title={t.referenceId}
                className="inline-block rounded bg-muted/70 px-2 py-0.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap"
              >
                {formatReferenceDisplay(t.referenceId)}
              </span>
            )
          },
          {
            key: 'desc',
            header: 'Description',
            className: 'min-w-[260px]',
            render: (t: any) => (
              <div className="max-w-md">
                <p className="text-sm text-foreground line-clamp-1" title={t.description}>
                  {t.description}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {(t.entries || []).length} ledger legs · {t.createdBy?.name || 'System'}
                </p>
              </div>
            )
          },
          {
            key: 'amt',
            header: 'Total (DR = CR)',
            className: 'text-right whitespace-nowrap',
            render: (t: any) => (
              <span className="font-semibold tabular-nums text-foreground whitespace-nowrap">
                {formatINR(t.totalDebitMinor)}
              </span>
            )
          },
          {
            key: 'status',
            header: 'Status',
            className: 'whitespace-nowrap',
            render: (t: any) => <StatusBadge status={t.status} />
          },
          {
            key: 'actions',
            header: 'Actions',
            className: 'whitespace-nowrap text-right',
            render: (t: any) => (
              <div className="flex items-center justify-end gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setDetailTxn(t)}>
                  <Eye className="h-3.5 w-3.5" />
                  Entries
                </Button>
                {isAdmin && t.status === 'POSTED' && t.transactionType !== 'REVERSAL' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-[#DC2626]/40 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                    onClick={() => setReverseTarget(t)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reverse
                  </Button>
                )}
              </div>
            )
          }
        ]}
      />

      {/* Journal Entries Modal */}
      <Modal
        open={!!detailTxn}
        onClose={() => setDetailTxn(null)}
        title={`Journal Entries — ${detailTxn?.transactionNumber}`}
        description={detailTxn?.description}
        maxWidth="max-w-3xl"
      >
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl border bg-muted/30 p-3 text-xs sm:grid-cols-4">
          <div>
            <span className="text-muted-foreground block">Type</span>
            <span className="font-semibold">
              {TYPE_LABELS[detailTxn?.transactionType] || detailTxn?.transactionType}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block">Reference</span>
            <span className="font-mono font-semibold">{detailTxn?.referenceId}</span>
          </div>
          <div>
            <span className="text-muted-foreground block">Status</span>
            <StatusBadge status={detailTxn?.status} />
          </div>
          <div>
            <span className="text-muted-foreground block">Posted By</span>
            <span className="font-semibold">{detailTxn?.createdBy?.name || 'System'}</span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/50 font-semibold uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">COA Account</th>
                <th className="px-3 py-2.5">Sub-Ledger</th>
                <th className="px-3 py-2.5">Description</th>
                <th className="px-3 py-2.5 text-right">Debit</th>
                <th className="px-3 py-2.5 text-right">Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(detailTxn?.entries || []).map((e: any) => (
                <tr key={e._id}>
                  <td className="px-3 py-2.5 font-medium whitespace-nowrap">
                    <span className="font-mono text-[#08732F] dark:text-emerald-400">{e.coaCode}</span> ·{' '}
                    {e.coaAccountId?.name}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                    {e.companyAccountId?.accountName || e.clientId?.clientName || '—'}
                  </td>
                  <td className="px-3 py-2.5">{e.description}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {e.debitMinor > 0 ? (
                      <span className="font-semibold text-[#15803D] dark:text-emerald-400">
                        {formatINR(e.debitMinor)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {e.creditMinor > 0 ? (
                      <span className="font-semibold text-[#F58220]">
                        {formatINR(e.creditMinor)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t bg-muted/40 font-semibold">
              <tr>
                <td colSpan={3} className="px-3 py-2.5 text-right uppercase text-[11px] text-muted-foreground">
                  Balanced Journal Totals
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                  {formatINR(detailTxn?.totalDebitMinor)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                  {formatINR(detailTxn?.totalCreditMinor)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Modal>

      {/* Reversal Modal */}
      <Modal
        open={!!reverseTarget}
        onClose={() => setReverseTarget(null)}
        title="Reverse Posted Transaction"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reverseMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-muted-foreground">
            Posted entries are immutable. Reversing{' '}
            <strong className="font-mono text-foreground">{reverseTarget?.transactionNumber}</strong>{' '}
            ({formatINR(reverseTarget?.totalDebitMinor)}) will post an equal and opposite reversal
            journal transaction.
          </p>
          <div className="space-y-1.5">
            <Label>Mandatory Reversal Reason</Label>
            <Input
              required
              minLength={3}
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g. Duplicate bank entry posted in error"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={reverseMutation.isPending}>
              {reverseMutation.isPending ? 'Posting...' : 'Post Reversal'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
