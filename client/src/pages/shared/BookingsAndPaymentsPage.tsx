import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  LayoutGrid,
  List,
  Search,
  ShieldCheck,
  Wallet,
  X,
  XCircle
} from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR } from '../../utils/format';
import { Badge, Button, Card, CardContent, Input, Label, Modal, Select } from '../../components/ui/Primitives';
import {
  DataTable,
  EmptyState,
  LoadingState,
  PageHeader,
  StatCard,
  StatusBadge
} from '../../components/common/CommonComponents';

export function BookingsAndPaymentsPage(_props?: { defaultTab?: 'bookings' | 'payments' }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [approveTarget, setApproveTarget] = useState<any>(null);
  const [approveAccountId, setApproveAccountId] = useState('');
  const [approveNote, setApproveNote] = useState('');

  const [rejectTarget, setRejectTarget] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');

  const { data: bookingsData, isLoading: bookingsLoading } = useQuery({
    queryKey: ['bookings', statusFilter, search, page],
    queryFn: () =>
      crmApi.getBookings({
        bookingStatus: statusFilter || undefined,
        search: search.trim() || undefined,
        page,
        limit: 24
      })
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['company-accounts'],
    queryFn: () => crmApi.getCompanyAccounts({ status: 'ACTIVE' })
  });

  const rawBookings: any[] = bookingsData?.data || [];

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rawBookings;
    return rawBookings.filter(
      (b) =>
        String(b.bookingCode || '').toLowerCase().includes(q) ||
        String(b.clientId?.clientName || '').toLowerCase().includes(q) ||
        String(b.clientId?.clientCode || '').toLowerCase().includes(q) ||
        String(b.remarks || b.serviceDetails?.remarks || '').toLowerCase().includes(q)
    );
  }, [rawBookings, search]);

  const bookingStats = useMemo(() => {
    const total = bookingsData?.meta?.total ?? rawBookings.length;
    const pendingCount = rawBookings.filter((b) =>
      ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(b.bookingStatus) && !b.isChargedToClient
    ).length;
    const confirmedCount = rawBookings.filter((b) =>
      ['CONFIRMED', 'COMPLETED'].includes(b.bookingStatus)
    ).length;
    const totalVolumeMinor = rawBookings.reduce((s, b) => s + (b.clientChargeMinor || 0), 0);
    return { total, pendingCount, confirmedCount, totalVolumeMinor };
  }, [bookingsData, rawBookings]);

  const hasActiveFilters = Boolean(search || statusFilter);
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPage(1);
  };

  const approveMutation = useMutation({
    mutationFn: () =>
      crmApi.approveBooking(approveTarget._id, {
        companyAccountId: approveAccountId,
        note: approveNote || undefined
      }),
    onSuccess: () => {
      toast({
        type: 'success',
        title: 'Approved & deducted from company account',
        message: 'Ledger transaction posted and client prepaid/receivable updated.'
      });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['accounts-dashboard'] });
      setApproveTarget(null);
      setApproveNote('');
    },
    onError: (err) => toast({ type: 'error', title: 'Approval error', message: extractErrorMessage(err) })
  });

  const rejectMutation = useMutation({
    mutationFn: () => crmApi.rejectBooking(rejectTarget._id, rejectReason),
    onSuccess: () => {
      toast({ type: 'info', title: 'Request rejected and reservation released' });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      setRejectTarget(null);
      setRejectReason('');
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const openApproveModal = (b: any) => {
    setApproveTarget(b);
    setApproveAccountId((prev) => prev || accounts[0]?._id || '');
    setApproveNote('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fund Usage & Service Requests"
        description="Review client fund requests with mandatory remarks. Approving deducts directly from the selected company account."
        actions={
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'table' ? 'bg-[#08732F] text-white' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'cards' ? 'bg-[#08732F] text-white' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
          </div>
        }
      />

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Requests"
          value={bookingStats.total}
          subtitle={`${filteredBookings.length} shown`}
          icon={<FileText className="h-5 w-5" />}
        />
        <StatCard
          title="Pending Approval"
          value={bookingStats.pendingCount}
          subtitle="Awaiting account deduction"
          icon={<Clock className="h-5 w-5" />}
          tone="warning"
        />
        <StatCard
          title="Approved & Disbursed"
          value={bookingStats.confirmedCount}
          subtitle="Deducted from company account"
          icon={<ShieldCheck className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Total Requested Volume"
          value={formatINR(bookingStats.totalVolumeMinor)}
          subtitle="On current view"
          icon={<Wallet className="h-5 w-5" />}
        />
      </div>

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[230px] flex-1 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Search className="h-3 w-3" />
                Search Requests
              </Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Search by BK code, client name/ID, or remarks..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>

            <div className="w-48 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Filter className="h-3 w-3" />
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
                <option value="REQUESTED">Requested</option>
                <option value="CONFIRMED">Confirmed / Disbursed</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </Select>
            </div>

            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="h-9">
                <X className="h-3.5 w-3.5" />
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Cards or Table View */}
      {bookingsLoading ? (
        <LoadingState label="Loading fund requests..." />
      ) : filteredBookings.length === 0 ? (
        <EmptyState
          title="No matching requests"
          description="Try clearing search or changing status filters."
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredBookings.map((b: any) => {
              const isPending =
                ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(b.bookingStatus) &&
                !b.isChargedToClient;
              const remarksText = b.remarks || b.serviceDetails?.remarks || b.serviceDetails?.category || '—';
              return (
                <Card
                  key={b._id}
                  className="flex flex-col justify-between overflow-hidden transition-all hover:border-[#08732F]/45 hover:shadow-md"
                >
                  <div className="flex h-1 w-full">
                    <div className={isPending ? 'w-full bg-[#F58220]' : 'w-full bg-[#08732F]'} />
                  </div>
                  <CardContent className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="whitespace-nowrap rounded bg-[#08732F]/10 px-2 py-0.5 font-mono text-xs font-bold text-[#08732F] dark:text-emerald-300">
                            {b.bookingCode}
                          </span>
                          <Badge variant="secondary">{b.bookingType}</Badge>
                        </div>
                        <StatusBadge status={b.bookingStatus} />
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-b border-border/70 pb-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-[#08732F]" />
                            <span className="truncate">{b.clientId?.clientName || 'Client'}</span>
                          </div>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {b.clientId?.clientCode}
                          </span>
                        </div>
                        <div className="shrink-0 text-right text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 whitespace-nowrap">
                            <Calendar className="h-3 w-3" />
                            {formatDateTime(b.createdAt)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 rounded-lg border border-border/70 bg-[#F2F5F1]/80 dark:bg-muted/30 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Remarks / Purpose
                          </span>
                          {b.serviceDetails?.category && (
                            <span className="text-[10px] font-medium text-[#08732F] dark:text-emerald-400">
                              {b.serviceDetails.category}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs font-medium text-foreground" title={remarksText}>
                          {remarksText}
                        </p>
                      </div>

                      <div className="mt-3 rounded-lg border border-[#08732F]/20 bg-[#08732F]/5 p-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Requested Amount
                          </span>
                          {b.isChargedToClient && (
                            <span className="text-[11px] text-muted-foreground">
                              Prepaid: {formatINR(b.fundingBreakdown?.prepaidUsedMinor)} · Credit:{' '}
                              {formatINR(b.fundingBreakdown?.creditUsedMinor)}
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 block text-xl font-bold tabular-nums text-[#08732F] dark:text-emerald-300">
                          {formatINR(b.clientChargeMinor)}
                        </span>
                      </div>
                    </div>

                    {isPending && (
                      <div className="mt-4 flex items-center gap-2 border-t border-border/70 pt-3">
                        <Button
                          size="sm"
                          className="flex-1 justify-center whitespace-nowrap"
                          onClick={() => openApproveModal(b)}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Approve & Deduct
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="justify-center whitespace-nowrap border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                          onClick={() => setRejectTarget(b)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {bookingsData?.meta && bookingsData.meta.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {bookingsData.meta.page} of {bookingsData.meta.totalPages} ({bookingsData.meta.total} total)
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={bookingsData.meta.page <= 1}
                  onClick={() => setPage(bookingsData.meta.page - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={bookingsData.meta.page >= bookingsData.meta.totalPages}
                  onClick={() => setPage(bookingsData.meta.page + 1)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <DataTable
          isLoading={bookingsLoading}
          data={filteredBookings}
          meta={bookingsData?.meta}
          onPageChange={setPage}
          keyExtractor={(b: any) => b._id}
          emptyTitle="No requests found"
          columns={[
            {
              key: 'code',
              header: 'Request',
              render: (b: any) => (
                <div className="whitespace-nowrap">
                  <div className="font-mono text-xs font-semibold">{b.bookingCode}</div>
                  <div className="text-[11px] text-muted-foreground">{b.bookingType}</div>
                </div>
              )
            },
            {
              key: 'client',
              header: 'Client',
              render: (b: any) => (
                <div className="whitespace-nowrap">
                  <div className="font-medium">{b.clientId?.clientName}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{b.clientId?.clientCode}</div>
                </div>
              )
            },
            {
              key: 'remarks',
              header: 'Remarks / Purpose',
              className: 'min-w-[200px]',
              render: (b: any) => (
                <div className="max-w-xs text-xs">
                  <p className="font-medium text-foreground line-clamp-2" title={b.remarks || b.serviceDetails?.remarks}>
                    {b.remarks || b.serviceDetails?.remarks || b.serviceDetails?.category || '—'}
                  </p>
                  {b.serviceDetails?.category && (
                    <span className="text-[11px] text-muted-foreground">{b.serviceDetails.category}</span>
                  )}
                </div>
              )
            },
            {
              key: 'amount',
              header: 'Amount',
              render: (b: any) => <span className="font-semibold whitespace-nowrap">{formatINR(b.clientChargeMinor)}</span>
            },
            { key: 'bstatus', header: 'Status', render: (b: any) => <StatusBadge status={b.bookingStatus} /> },
            {
              key: 'date',
              header: 'Created',
              render: (b: any) => <span className="whitespace-nowrap text-xs">{formatDateTime(b.createdAt)}</span>
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (b: any) =>
                ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(b.bookingStatus) && !b.isChargedToClient ? (
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <Button size="sm" onClick={() => openApproveModal(b)}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Approve & Deduct
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white"
                      onClick={() => setRejectTarget(b)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Finalized</span>
                )
            }
          ]}
        />
      )}

      {/* Approve & Deduct Modal */}
      <Modal
        open={!!approveTarget}
        onClose={() => setApproveTarget(null)}
        title={`Approve & Deduct — ${approveTarget?.bookingCode || ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            approveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="rounded-xl border border-[#08732F]/20 bg-[#F2F5F1]/80 dark:bg-muted/30 p-3.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Client</span>
              <span className="font-semibold text-foreground">
                {approveTarget?.clientId?.clientName} ({approveTarget?.clientId?.clientCode})
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Amount</span>
              <span className="text-sm font-bold text-[#08732F] dark:text-emerald-300">
                {formatINR(approveTarget?.clientChargeMinor)}
              </span>
            </div>
            {(approveTarget?.remarks || approveTarget?.serviceDetails?.remarks) && (
              <div className="border-t border-border/60 pt-1.5">
                <span className="text-muted-foreground block">Remarks / Purpose:</span>
                <span className="font-medium text-foreground">
                  {approveTarget?.remarks || approveTarget?.serviceDetails?.remarks}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Deduct From Company Account</Label>
            <Select required value={approveAccountId} onChange={(e) => setApproveAccountId(e.target.value)}>
              <option value="">Select active company account...</option>
              {accounts.map((a: any) => (
                <option key={a._id} value={a._id}>
                  {a.accountCode} — {a.accountName} ({formatINR(a.currentBalanceMinor)})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Approval Note (Optional)</Label>
            <Input
              placeholder="e.g. Approved & paid from HDFC"
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
            />
          </div>

          <p className="text-[11px] text-muted-foreground">
            This will deduct <strong>{formatINR(approveTarget?.clientChargeMinor)}</strong> directly from the selected
            Company Account in one ledger transaction and update the client&apos;s prepaid/receivable balance.
          </p>

          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setApproveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={approveMutation.isPending}>
              {approveMutation.isPending ? 'Processing...' : 'Approve & Deduct'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title="Reject Request">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            rejectMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Input required minLength={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setRejectTarget(null)}>Cancel</Button>
            <Button type="submit" variant="destructive">Reject Request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
