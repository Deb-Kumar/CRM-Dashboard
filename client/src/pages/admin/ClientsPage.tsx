import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  LayoutGrid,
  List,
  Mail,
  Phone,
  Plus,
  Search,
  Sliders,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap
} from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatINR, majorToMinor, minorToMajor } from '../../utils/format';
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
  EmptyState,
  LoadingState,
  PageHeader,
  StatCard,
  StatusBadge
} from '../../components/common/CommonComponents';

type WalletFilter = 'ALL' | 'HAS_PREPAID' | 'HAS_RECEIVABLE' | 'ZERO_BALANCE';
type SortOption = 'NEWEST' | 'CODE_ASC' | 'SPENDING_DESC' | 'RECEIVABLE_DESC';

export function ClientsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [walletFilter, setWalletFilter] = useState<WalletFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('CODE_ASC');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    clientName: '',
    companyName: '',
    email: '',
    phone: '',
    address: '',
    creditLimitMajor: '50000',
    loginPassword: ''
  });

  const [limitTarget, setLimitTarget] = useState<any>(null);
  const [newLimitMajor, setNewLimitMajor] = useState('');
  const [limitReason, setLimitReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['clients', search, statusFilter, page],
    queryFn: () =>
      crmApi.getClients({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        page,
        limit: 24
      })
  });

  const rawClients: any[] = data?.data || [];

  const filteredClients = useMemo(() => {
    let list = [...rawClients];
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          String(c.clientCode || '').toLowerCase().includes(q) ||
          String(c.clientName || '').toLowerCase().includes(q) ||
          String(c.companyName || '').toLowerCase().includes(q) ||
          String(c.email || '').toLowerCase().includes(q) ||
          String(c.phone || '').toLowerCase().includes(q)
      );
    }
    if (walletFilter === 'HAS_PREPAID') {
      list = list.filter((c) => (c.wallet?.prepaidBalanceMinor || 0) > 0);
    } else if (walletFilter === 'HAS_RECEIVABLE') {
      list = list.filter((c) => (c.wallet?.outstandingReceivableMinor || 0) > 0);
    } else if (walletFilter === 'ZERO_BALANCE') {
      list = list.filter(
        (c) =>
          (c.wallet?.prepaidBalanceMinor || 0) === 0 &&
          (c.wallet?.outstandingReceivableMinor || 0) === 0
      );
    }

    if (sortBy === 'CODE_ASC') {
      list.sort((a, b) => String(a.clientCode).localeCompare(String(b.clientCode)));
    } else if (sortBy === 'SPENDING_DESC') {
      list.sort(
        (a, b) =>
          (b.wallet?.totalAvailableSpendingPowerMinor || 0) -
          (a.wallet?.totalAvailableSpendingPowerMinor || 0)
      );
    } else if (sortBy === 'RECEIVABLE_DESC') {
      list.sort(
        (a, b) =>
          (b.wallet?.outstandingReceivableMinor || 0) -
          (a.wallet?.outstandingReceivableMinor || 0)
      );
    }
    return list;
  }, [rawClients, search, walletFilter, sortBy]);

  const stats = useMemo(() => {
    const total = data?.meta?.total ?? rawClients.length;
    const activeCount = rawClients.filter((c) => c.status === 'ACTIVE').length;
    const totalSpendingPower = rawClients.reduce(
      (s, c) => s + (c.wallet?.totalAvailableSpendingPowerMinor || 0),
      0
    );
    const totalReceivables = rawClients.reduce(
      (s, c) => s + (c.wallet?.outstandingReceivableMinor || 0),
      0
    );
    return { total, activeCount, totalSpendingPower, totalReceivables };
  }, [data, rawClients]);

  const hasActiveFilters = Boolean(search || statusFilter || walletFilter !== 'ALL');

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setWalletFilter('ALL');
    setPage(1);
  };

  const createMutation = useMutation({
    mutationFn: () =>
      crmApi.createClient({
        clientName: form.clientName,
        companyName: form.companyName || undefined,
        email: form.email,
        phone: form.phone,
        address: form.address || undefined,
        assignedCreditLimitMinor: majorToMinor(form.creditLimitMajor || '0'),
        loginPassword: form.loginPassword || undefined
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Client created with linked wallet' });
      qc.invalidateQueries({ queryKey: ['clients'] });
      setCreateOpen(false);
      setForm({
        clientName: '',
        companyName: '',
        email: '',
        phone: '',
        address: '',
        creditLimitMajor: '50000',
        loginPassword: ''
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const creditLimitMutation = useMutation({
    mutationFn: () =>
      crmApi.updateCreditLimit(limitTarget._id, {
        assignedCreditLimitMinor: majorToMinor(newLimitMajor),
        reason: limitReason
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Credit limit updated' });
      qc.invalidateQueries({ queryKey: ['clients'] });
      setLimitTarget(null);
      setLimitReason('');
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (c: any) =>
      crmApi.updateClient(c._id, {
        status: c.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Client status updated' });
      qc.invalidateQueries({ queryKey: ['clients'] });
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
        message: `${c.clientName} spend requests will now ${!c.autoApproveSpend ? 'auto-approve below threshold' : 'require manual approval'}.`
      });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['client-statement'] });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const getInitials = (name: string) =>
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Management"
        description="Manage corporate clients, configure credit limits, and monitor wallet spending power."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'cards'
                    ? 'bg-[#08732F] text-white'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'table'
                    ? 'bg-[#08732F] text-white'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Table
              </button>
            </div>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Client
            </Button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Clients"
          value={stats.total}
          subtitle={`${filteredClients.length} shown`}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          title="Active Clients"
          value={stats.activeCount}
          subtitle="Permitted for bookings"
          icon={<UserCheck className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Available Spending Power"
          value={formatINR(stats.totalSpendingPower)}
          subtitle="Prepaid + available credit"
          icon={<Wallet className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Outstanding Receivables"
          value={formatINR(stats.totalReceivables)}
          subtitle="Unsettled credit usage"
          icon={<Sliders className="h-5 w-5" />}
          tone={stats.totalReceivables > 0 ? 'warning' : 'default'}
        />
      </div>

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[240px] flex-1 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Search className="h-3 w-3" />
                Search Clients
              </Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Search by ID (e.g. 0002 or CL-0002), name, company, or email..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>

            <div className="w-40 space-y-1.5">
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
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="INACTIVE">Inactive</option>
              </Select>
            </div>

            <div className="w-48 space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Wallet Filter
              </Label>
              <Select
                value={walletFilter}
                onChange={(e) => setWalletFilter(e.target.value as WalletFilter)}
              >
                <option value="ALL">All Wallets</option>
                <option value="HAS_PREPAID">Has Prepaid Balance</option>
                <option value="HAS_RECEIVABLE">Has Receivable</option>
                <option value="ZERO_BALANCE">Zero Used / Fresh</option>
              </Select>
            </div>

            <div className="w-48 space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Sort By
              </Label>
              <Select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
              >
                <option value="CODE_ASC">Client ID (CL-0001 →)</option>
                <option value="NEWEST">Newest Created</option>
                <option value="SPENDING_DESC">Highest Spending Power</option>
                <option value="RECEIVABLE_DESC">Highest Receivable</option>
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

      {/* Client Cards View (Default) or Table View */}
      {isLoading ? (
        <LoadingState label="Loading clients..." />
      ) : filteredClients.length === 0 ? (
        <EmptyState
          title="No clients match your filters"
          description="Try clearing search keywords or switching the status/wallet filter."
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            ) : (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                New Client
              </Button>
            )
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredClients.map((c: any) => (
              <Card
                key={c._id}
                className="flex flex-col justify-between transition-all hover:border-[#08732F]/40 hover:shadow-md"
              >
                <CardContent className="flex flex-1 flex-col justify-between p-5">
                  {/* Top Header */}
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#08732F]/10 text-sm font-bold text-[#08732F] dark:bg-emerald-500/15 dark:text-emerald-300">
                          {getInitials(c.clientName || 'CL')}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#08732F]/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#08732F] dark:text-emerald-400">
                              {c.clientCode}
                            </span>
                            <Badge variant="default">CLIENT</Badge>
                            <StatusBadge status={c.status} />
                            <Badge variant={c.autoApproveSpend ? 'success' : 'secondary'}>
                              {c.autoApproveSpend ? 'Auto-Approve' : 'Manual'}
                            </Badge>
                          </div>
                          <h3 className="mt-1 truncate text-base font-bold text-foreground">
                            {c.clientName}
                          </h3>
                        </div>
                      </div>
                    </div>

                    {/* Company & Contact */}
                    <div className="mt-3 space-y-1.5 border-b border-border/70 pb-3 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2 truncate">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-[#F58220]" />
                        <span className="truncate font-medium text-foreground/85">
                          {c.companyName || 'Individual Client'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 truncate">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{c.email}</span>
                      </div>
                      <div className="flex items-center gap-2 truncate">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{c.phone}</span>
                      </div>
                    </div>

                    {/* Financial Snapshot Grid */}
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-border/60 bg-[#F2F5F1]/70 dark:bg-muted/30 p-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Prepaid
                        </span>
                        <span
                          className={`mt-0.5 block text-sm font-bold tabular-nums ${
                            (c.wallet?.prepaidBalanceMinor || 0) > 0
                              ? 'text-[#15803D] dark:text-emerald-400'
                              : 'text-foreground'
                          }`}
                        >
                          {formatINR(c.wallet?.prepaidBalanceMinor)}
                        </span>
                      </div>

                      <div className="rounded-lg border border-border/60 bg-[#F2F5F1]/70 dark:bg-muted/30 p-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Credit Limit
                        </span>
                        <span className="mt-0.5 block text-sm font-bold tabular-nums text-foreground">
                          {formatINR(c.assignedCreditLimitMinor)}
                        </span>
                      </div>

                      <div className="rounded-lg border border-border/60 bg-[#F2F5F1]/70 dark:bg-muted/30 p-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Receivable
                        </span>
                        <span
                          className={`mt-0.5 block text-sm font-bold tabular-nums ${
                            (c.wallet?.outstandingReceivableMinor || 0) > 0
                              ? 'text-[#DC2626]'
                              : 'text-foreground'
                          }`}
                        >
                          {formatINR(c.wallet?.outstandingReceivableMinor)}
                        </span>
                      </div>

                      <div className="rounded-lg border border-[#08732F]/25 bg-[#08732F]/5 dark:bg-emerald-500/10 p-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#08732F] dark:text-emerald-300">
                          Spending Power
                        </span>
                        <span className="mt-0.5 block text-sm font-bold tabular-nums text-[#08732F] dark:text-emerald-300">
                          {formatINR(c.wallet?.totalAvailableSpendingPowerMinor)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Actions Footer */}
                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/70 pt-3">
                    <Link to={`/admin/clients/${c._id}`} className="block">
                      <Button size="sm" className="w-full justify-center whitespace-nowrap">
                        <Eye className="h-3.5 w-3.5" />
                        Details
                      </Button>
                    </Link>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-center whitespace-nowrap border-[#F58220]/40 bg-[#F58220]/10 text-[#C25E08] hover:bg-[#F58220] hover:text-white dark:text-amber-300"
                      onClick={() => {
                        setLimitTarget(c);
                        setNewLimitMajor(minorToMajor(c.assignedCreditLimitMinor));
                      }}
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      Credit Limit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={autoApproveMutation.isPending}
                      className={`w-full justify-center whitespace-nowrap ${
                        c.autoApproveSpend
                          ? 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                          : 'border-border bg-muted/40 text-muted-foreground hover:bg-[#08732F] hover:text-white'
                      }`}
                      onClick={() => autoApproveMutation.mutate(c)}
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {c.autoApproveSpend ? 'Auto-Approve: ON' : 'Auto-Approve: OFF'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className={`w-full justify-center whitespace-nowrap ${
                        c.status === 'ACTIVE'
                          ? 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white'
                          : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                      }`}
                      onClick={() => toggleStatusMutation.mutate(c)}
                    >
                      {c.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {data?.meta && data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {data.meta.page} of {data.meta.totalPages} ({data.meta.total} total)
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.meta.page <= 1}
                  onClick={() => setPage(data.meta.page - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={data.meta.page >= data.meta.totalPages}
                  onClick={() => setPage(data.meta.page + 1)}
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
          isLoading={isLoading}
          data={filteredClients}
          meta={data?.meta}
          onPageChange={setPage}
          keyExtractor={(c: any) => c._id}
          emptyTitle="No clients found"
          columns={[
            {
              key: 'code',
              header: 'Client ID',
              render: (c: any) => <span className="font-mono text-xs font-semibold">{c.clientCode}</span>
            },
            {
              key: 'name',
              header: 'Client',
              render: (c: any) => (
                <div>
                  <div className="font-medium">{c.clientName}</div>
                  <div className="text-xs text-muted-foreground">{c.companyName || c.email}</div>
                </div>
              )
            },
            { key: 'prepaid', header: 'Prepaid', render: (c: any) => formatINR(c.wallet?.prepaidBalanceMinor) },
            { key: 'limit', header: 'Credit Limit', render: (c: any) => formatINR(c.assignedCreditLimitMinor) },
            { key: 'rec', header: 'Receivable', render: (c: any) => formatINR(c.wallet?.outstandingReceivableMinor) },
            {
              key: 'power',
              header: 'Spending Power',
              render: (c: any) => (
                <span className="font-semibold tabular-nums text-[#08732F] dark:text-emerald-400">
                  {formatINR(c.wallet?.totalAvailableSpendingPowerMinor)}
                </span>
              )
            },
            { key: 'status', header: 'Status', render: (c: any) => <StatusBadge status={c.status} /> },
            {
              key: 'autoApprove',
              header: 'Auto-Approve',
              render: (c: any) => (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={autoApproveMutation.isPending}
                  className={
                    c.autoApproveSpend
                      ? 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-[#08732F] hover:text-white'
                  }
                  onClick={() => autoApproveMutation.mutate(c)}
                >
                  <Zap className="h-3.5 w-3.5" />
                  {c.autoApproveSpend ? 'Enabled' : 'Disabled'}
                </Button>
              )
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (c: any) => (
                <div className="flex items-center gap-1.5">
                  <Link to={`/admin/clients/${c._id}`}>
                    <Button size="sm" variant="outline">
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setLimitTarget(c);
                      setNewLimitMajor(minorToMajor(c.assignedCreditLimitMinor));
                    }}
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    Credit Limit
                  </Button>
                </div>
              )
            }
          ]}
        />
      )}

      {/* Create Client Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Client Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Client Name</Label>
              <Input required value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Company Name</Label>
              <Input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Address</Label>
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Assigned Credit Limit (INR)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.creditLimitMajor}
                onChange={(e) => setForm({ ...form, creditLimitMajor: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Portal Login Password (optional)</Label>
              <Input
                type="password"
                minLength={8}
                placeholder="8+ chars to enable login"
                value={form.loginPassword}
                onChange={(e) => setForm({ ...form, loginPassword: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create Client</Button>
          </div>
        </form>
      </Modal>

      {/* Credit Limit Modal */}
      <Modal open={!!limitTarget} onClose={() => setLimitTarget(null)} title={`Update Credit Limit — ${limitTarget?.clientName}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            creditLimitMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>New Credit Limit (INR)</Label>
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={newLimitMajor}
              onChange={(e) => setNewLimitMajor(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Audit Reason</Label>
            <Input
              required
              minLength={3}
              value={limitReason}
              onChange={(e) => setLimitReason(e.target.value)}
              placeholder="e.g. Annual credit review approved"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLimitTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={creditLimitMutation.isPending}>Update Limit</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
