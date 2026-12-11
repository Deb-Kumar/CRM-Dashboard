import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Banknote,
  Building,
  Calendar,
  FileText,
  Filter,
  Landmark,
  LayoutGrid,
  List,
  Plus,
  PlusCircle,
  Power,
  Search,
  Wallet,
  X
} from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR, majorToMinor } from '../../utils/format';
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

export function CompanyAccountsPage() {
  const { user, hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'ADMIN';
  const canCreate = isAdmin || hasPermission('accounts:create');
  const canTransfer = isAdmin || hasPermission('accounts:transfer');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const [createOpen, setCreateOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [addBalanceOpen, setAddBalanceOpen] = useState(false);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [statementAccountId, setStatementAccountId] = useState<string | null>(null);

  const [addBalanceForm, setAddBalanceForm] = useState({
    accountId: '',
    amountMajor: '',
    reference: '',
    description: ''
  });

  const [form, setForm] = useState({
    accountName: '',
    accountType: 'BANK',
    bankName: '',
    accountNumber: '',
    openingBalanceMajor: '0'
  });

  const [transferForm, setTransferForm] = useState({
    sourceAccountId: '',
    destinationAccountId: '',
    amountMajor: '',
    description: ''
  });

  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ['company-accounts'],
    queryFn: () => crmApi.getCompanyAccounts()
  });

  const { data: statementData, isLoading: statementLoading } = useQuery({
    queryKey: ['account-statement', statementAccountId],
    queryFn: () => crmApi.getAccountStatement(statementAccountId!, { limit: 30 }),
    enabled: !!statementAccountId
  });

  const { data: detailAccount, isLoading: detailLoading } = useQuery({
    queryKey: ['account-details', detailAccountId, isAdmin],
    queryFn: () => crmApi.getCompanyAccount(detailAccountId!, isAdmin),
    enabled: !!detailAccountId
  });

  const { data: detailStatement, isLoading: detailStatementLoading } = useQuery({
    queryKey: ['account-detail-statement', detailAccountId],
    queryFn: () => crmApi.getAccountStatement(detailAccountId!, { limit: 10 }),
    enabled: !!detailAccountId
  });

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a: any) => {
      if (typeFilter && a.accountType !== typeFilter) return false;
      if (statusFilter && a.status !== statusFilter) return false;
      if (q) {
        const match =
          String(a.accountCode || '').toLowerCase().includes(q) ||
          String(a.accountName || '').toLowerCase().includes(q) ||
          String(a.bankName || '').toLowerCase().includes(q) ||
          String(a.accountNumber || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [accounts, search, typeFilter, statusFilter]);

  const stats = useMemo(() => {
    const active = accounts.filter((a: any) => a.status === 'ACTIVE');
    const totalBalance = active.reduce((s: number, a: any) => s + (a.currentBalanceMinor || 0), 0);
    const bankAccs = active.filter((a: any) => a.accountType === 'BANK');
    const bankBalance = bankAccs.reduce((s: number, a: any) => s + (a.currentBalanceMinor || 0), 0);
    const otherAccs = active.filter((a: any) => a.accountType !== 'BANK');
    const otherBalance = otherAccs.reduce((s: number, a: any) => s + (a.currentBalanceMinor || 0), 0);
    return {
      totalCount: accounts.length,
      activeCount: active.length,
      totalBalance,
      bankCount: bankAccs.length,
      bankBalance,
      otherCount: otherAccs.length,
      otherBalance
    };
  }, [accounts]);

  const hasActiveFilters = Boolean(search || typeFilter || statusFilter);

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('');
    setStatusFilter('');
  };

  const createMutation = useMutation({
    mutationFn: () =>
      crmApi.createCompanyAccount({
        accountName: form.accountName,
        accountType: form.accountType,
        bankName: form.bankName || undefined,
        accountNumber: form.accountNumber || undefined,
        openingBalanceMinor: majorToMinor(form.openingBalanceMajor)
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Company account created' });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
      setCreateOpen(false);
      setForm({
        accountName: '',
        accountType: 'BANK',
        bankName: '',
        accountNumber: '',
        openingBalanceMajor: '0'
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (acc: any) =>
      crmApi.updateCompanyAccount(acc._id, {
        status: acc.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Account status updated' });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const transferMutation = useMutation({
    mutationFn: () =>
      crmApi.transferFunds({
        sourceAccountId: transferForm.sourceAccountId,
        destinationAccountId: transferForm.destinationAccountId,
        amountMinor: majorToMinor(transferForm.amountMajor),
        description: transferForm.description
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Funds transferred & posted to ledger' });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      setTransferOpen(false);
      setTransferForm({
        sourceAccountId: '',
        destinationAccountId: '',
        amountMajor: '',
        description: ''
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Transfer failed', message: extractErrorMessage(err) })
  });

  const addBalanceMutation = useMutation({
    mutationFn: () =>
      crmApi.addCompanyAccountBalance(addBalanceForm.accountId, {
        amountMinor: majorToMinor(addBalanceForm.amountMajor),
        reference: addBalanceForm.reference || undefined,
        description: addBalanceForm.description
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Balance added and posted to ledger' });
      qc.invalidateQueries({ queryKey: ['company-accounts'] });
      qc.invalidateQueries({ queryKey: ['account-statement'] });
      qc.invalidateQueries({ queryKey: ['account-details'] });
      qc.invalidateQueries({ queryKey: ['account-detail-statement'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      setAddBalanceOpen(false);
      setAddBalanceForm({ accountId: '', amountMajor: '', reference: '', description: '' });
    },
    onError: (err) => toast({ type: 'error', title: 'Failed to add balance', message: extractErrorMessage(err) })
  });

  const openAddBalanceFor = (accountId = '') => {
    setAddBalanceForm({ accountId, amountMajor: '', reference: '', description: '' });
    setAddBalanceOpen(true);
  };

  const getAccountIcon = (type: string) => {
    if (type === 'BANK') return <Landmark className="h-5 w-5" />;
    if (type === 'CASH') return <Banknote className="h-5 w-5" />;
    return <Wallet className="h-5 w-5" />;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Accounts"
        description="Ledger-derived bank, cash, and financial accounts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
            {canCreate && (
              <Button
                variant="outline"
                className="border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300"
                onClick={() => openAddBalanceFor(filteredAccounts.find((a: any) => a.status === 'ACTIVE')?._id || '')}
              >
                <PlusCircle className="h-4 w-4" />
                Add Balance
              </Button>
            )}
            {canTransfer && (
              <Button variant="accent" onClick={() => setTransferOpen(true)}>
                <ArrowLeftRight className="h-4 w-4" />
                Transfer Funds
              </Button>
            )}
            {canCreate && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Account
              </Button>
            )}
          </div>
        }
      />

      {/* Treasury Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Active Funds"
          value={formatINR(stats.totalBalance)}
          subtitle={`${stats.activeCount} active of ${stats.totalCount} accounts`}
          icon={<Landmark className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Bank Accounts Balance"
          value={formatINR(stats.bankBalance)}
          subtitle={`${stats.bankCount} active bank account(s)`}
          icon={<Building className="h-5 w-5" />}
        />
        <StatCard
          title="Cash & Other Balances"
          value={formatINR(stats.otherBalance)}
          subtitle={`${stats.otherCount} active cash/other account(s)`}
          icon={<Banknote className="h-5 w-5" />}
          tone="warning"
        />
      </div>

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Search className="h-3 w-3" />
                Search Accounts
              </Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Search by code, account name, bank, or ref..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="w-40 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Filter className="h-3 w-3" />
                Account Type
              </Label>
              <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="">All Types</option>
                <option value="BANK">Bank Account</option>
                <option value="CASH">Cash Account</option>
                <option value="OTHER">Other Account</option>
              </Select>
            </div>

            <div className="w-40 space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Status
              </Label>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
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

      {/* Account Cards (Default) or Table */}
      {isLoading ? (
        <LoadingState label="Loading company accounts..." />
      ) : filteredAccounts.length === 0 ? (
        <EmptyState
          title="No company accounts found"
          description={
            hasActiveFilters
              ? 'Try clearing your search or filters.'
              : 'Create your first company bank or cash account.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            ) : canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Account
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredAccounts.map((a: any) => (
            <Card
              key={a._id}
              onClick={() => setDetailAccountId(a._id)}
              className="flex cursor-pointer flex-col justify-between overflow-hidden transition-all hover:border-[#08732F]/50 hover:shadow-md"
            >
              <div className="flex h-1 w-full">
                <div className={a.accountType === 'CASH' ? 'w-full bg-[#F58220]' : 'w-full bg-[#08732F]'} />
              </div>
              <CardContent className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          a.accountType === 'BANK'
                            ? 'bg-[#08732F]/10 text-[#08732F] dark:bg-emerald-500/15 dark:text-emerald-300'
                            : a.accountType === 'CASH'
                              ? 'bg-[#F58220]/15 text-[#C25E08] dark:text-amber-300'
                              : 'bg-secondary text-foreground'
                        }`}
                      >
                        {getAccountIcon(a.accountType)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-[#08732F] dark:text-emerald-400">
                            {a.accountCode}
                          </span>
                          <Badge variant={a.accountType === 'CASH' ? 'warning' : 'default'}>
                            {a.accountType}
                          </Badge>
                        </div>
                        <h3 className="mt-1 truncate text-base font-bold text-foreground">
                          {a.accountName}
                        </h3>
                      </div>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>

                  {/* Bank & Reference Info */}
                  <div className="mt-3 space-y-1 border-b border-border/70 pb-3 text-xs text-muted-foreground">
                    <div className="flex items-center justify-between">
                      <span>Institution</span>
                      <span className="font-medium text-foreground">
                        {a.bankName || (a.accountType === 'CASH' ? 'Internal Cash Vault' : '—')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Account Reference</span>
                      <span className="font-mono text-foreground">{a.accountNumber || '—'}</span>
                    </div>
                  </div>

                  {/* Balance Display */}
                  <div className="mt-3 rounded-xl border border-[#08732F]/20 bg-[#F2F5F1]/80 dark:bg-muted/30 p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Current Balance
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Opening: <strong className="tabular-nums">{formatINR(a.openingBalanceMinor)}</strong>
                      </span>
                    </div>
                    <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-[#08732F] dark:text-emerald-300">
                      {formatINR(a.currentBalanceMinor, a.currency)}
                    </p>
                  </div>
                </div>

                {/* Actions Footer */}
                <div
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-[#08732F]/30 bg-[#08732F]/10 text-[#08732F] hover:bg-[#08732F] hover:text-white dark:text-emerald-300"
                      onClick={() => setStatementAccountId(a._id)}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Statement
                    </Button>
                    {canCreate && a.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300"
                        onClick={() => openAddBalanceFor(a._id)}
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Add Balance
                      </Button>
                    )}
                    {canTransfer && a.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-[#F58220]/40 bg-[#F58220]/10 text-[#C25E08] hover:bg-[#F58220] hover:text-white dark:text-amber-300"
                        onClick={() => {
                          setTransferForm((prev) => ({ ...prev, sourceAccountId: a._id }));
                          setTransferOpen(true);
                        }}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Transfer
                      </Button>
                    )}
                  </div>

                  {isAdmin && (
                    <Button
                      size="sm"
                      variant="outline"
                      className={
                        a.status === 'ACTIVE'
                          ? 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white'
                          : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                      }
                      onClick={() => toggleStatusMutation.mutate(a)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {a.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <DataTable
          isLoading={isLoading}
          data={filteredAccounts}
          keyExtractor={(a: any) => a._id}
          emptyTitle="No company accounts"
          emptyDescription="Create your first company bank or cash account."
          columns={[
            { key: 'code', header: 'Code', render: (a: any) => <span className="font-mono text-xs">{a.accountCode}</span> },
            {
              key: 'name',
              header: 'Account',
              render: (a: any) => (
                <button
                  type="button"
                  onClick={() => setDetailAccountId(a._id)}
                  className="flex items-center gap-2 text-left hover:underline"
                >
                  <Landmark className="h-4 w-4 text-[#08732F]" />
                  <div>
                    <div className="font-medium text-foreground">{a.accountName}</div>
                    {a.bankName && <div className="text-xs text-muted-foreground">{a.bankName}</div>}
                  </div>
                </button>
              )
            },
            { key: 'type', header: 'Type', render: (a: any) => a.accountType },
            {
              key: 'num',
              header: 'Account Ref',
              render: (a: any) => <span className="font-mono text-xs">{a.accountNumber || '—'}</span>
            },
            {
              key: 'opening',
              header: 'Opening Balance',
              render: (a: any) => formatINR(a.openingBalanceMinor)
            },
            {
              key: 'current',
              header: 'Current Balance',
              render: (a: any) => (
                <span className="font-semibold tabular-nums">{formatINR(a.currentBalanceMinor)}</span>
              )
            },
            { key: 'status', header: 'Status', render: (a: any) => <StatusBadge status={a.status} /> },
            {
              key: 'actions',
              header: 'Actions',
              render: (a: any) => (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-[#08732F]/30 bg-[#08732F]/10 text-[#08732F] hover:bg-[#08732F] hover:text-white dark:text-emerald-300"
                    onClick={() => setStatementAccountId(a._id)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Statement
                  </Button>
                  {canCreate && a.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300"
                      onClick={() => openAddBalanceFor(a._id)}
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Add Balance
                    </Button>
                  )}
                  {isAdmin && (
                    <Button
                      size="sm"
                      variant="outline"
                      className={
                        a.status === 'ACTIVE'
                          ? 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white'
                          : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                      }
                      onClick={() => toggleStatusMutation.mutate(a)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {a.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </Button>
                  )}
                </div>
              )
            }
          ]}
        />
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Company Account">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Account Name</Label>
            <Input
              required
              value={form.accountName}
              onChange={(e) => setForm({ ...form, accountName: e.target.value })}
              placeholder="e.g. HDFC Corporate Current"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Account Type</Label>
              <Select
                value={form.accountType}
                onChange={(e) => setForm({ ...form, accountType: e.target.value })}
              >
                <option value="BANK">Bank Account</option>
                <option value="CASH">Cash Account</option>
                <option value="OTHER">Other Financial Account</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Opening Balance (INR)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.openingBalanceMajor}
                onChange={(e) => setForm({ ...form, openingBalanceMajor: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Bank Name (optional)</Label>
              <Input
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Account Number / Ref</Label>
              <Input
                value={form.accountNumber}
                onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create Account'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Inter-Account Transfer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            transferMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Source Account</Label>
            <Select
              required
              value={transferForm.sourceAccountId}
              onChange={(e) => setTransferForm({ ...transferForm, sourceAccountId: e.target.value })}
            >
              <option value="">Select source...</option>
              {accounts
                .filter((a: any) => a.status === 'ACTIVE')
                .map((a: any) => (
                  <option key={a._id} value={a._id}>
                    {a.accountCode} - {a.accountName} ({formatINR(a.currentBalanceMinor)})
                  </option>
                ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Destination Account</Label>
            <Select
              required
              value={transferForm.destinationAccountId}
              onChange={(e) =>
                setTransferForm({ ...transferForm, destinationAccountId: e.target.value })
              }
            >
              <option value="">Select destination...</option>
              {accounts
                .filter((a: any) => a.status === 'ACTIVE')
                .map((a: any) => (
                  <option key={a._id} value={a._id}>
                    {a.accountCode} - {a.accountName}
                  </option>
                ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Amount (INR)</Label>
            <Input
              type="number"
              step="0.01"
              min="1"
              required
              value={transferForm.amountMajor}
              onChange={(e) => setTransferForm({ ...transferForm, amountMajor: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input
              required
              value={transferForm.description}
              onChange={(e) => setTransferForm({ ...transferForm, description: e.target.value })}
              placeholder="e.g. Petty cash replenishment"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={transferMutation.isPending}>
              {transferMutation.isPending ? 'Posting...' : 'Execute Transfer'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!statementAccountId}
        onClose={() => setStatementAccountId(null)}
        title={`Account Statement ${statementData?.account?.accountName ? `— ${statementData.account.accountName}` : ''}`}
        maxWidth="max-w-3xl"
      >
        <DataTable
          isLoading={statementLoading}
          data={statementData?.data || []}
          keyExtractor={(e: any) => e._id}
          emptyTitle="No ledger movements yet"
          columns={[
            { key: 'date', header: 'Date', render: (e: any) => formatDateTime(e.transactionDate) },
            {
              key: 'txn',
              header: 'Txn #',
              render: (e: any) => (
                <span className="font-mono text-xs">{e.transactionId?.transactionNumber || e.entryNumber}</span>
              )
            },
            { key: 'desc', header: 'Description', render: (e: any) => e.description },
            {
              key: 'dr',
              header: 'Debit (+)',
              render: (e: any) => (e.debitMinor > 0 ? <span className="text-[#15803D] font-medium">{formatINR(e.debitMinor)}</span> : '—')
            },
            {
              key: 'cr',
              header: 'Credit (-)',
              render: (e: any) => (e.creditMinor > 0 ? <span className="text-[#DC2626] font-medium">{formatINR(e.creditMinor)}</span> : '—')
            }
          ]}
        />
      </Modal>

      {/* Add Balance to Particular Account Modal */}
      <Modal
        open={addBalanceOpen}
        onClose={() => setAddBalanceOpen(false)}
        title="Add Balance to Company Account"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addBalanceMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Target Company Account</Label>
            <Select
              required
              value={addBalanceForm.accountId}
              onChange={(e) => setAddBalanceForm({ ...addBalanceForm, accountId: e.target.value })}
            >
              <option value="">Select active account...</option>
              {accounts
                .filter((a: any) => a.status === 'ACTIVE')
                .map((a: any) => (
                  <option key={a._id} value={a._id}>
                    {a.accountCode} — {a.accountName} ({formatINR(a.currentBalanceMinor)})
                  </option>
                ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Amount to Add (INR)</Label>
              <Input
                type="number"
                step="0.01"
                min="1"
                required
                placeholder="e.g. 50000"
                value={addBalanceForm.amountMajor}
                onChange={(e) => setAddBalanceForm({ ...addBalanceForm, amountMajor: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Reference / UTR (Optional)</Label>
              <Input
                placeholder="e.g. UTR-9988123"
                value={addBalanceForm.reference}
                onChange={(e) => setAddBalanceForm({ ...addBalanceForm, reference: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Description / Reason</Label>
            <Input
              required
              minLength={3}
              placeholder="e.g. Capital injection / Bank top-up"
              value={addBalanceForm.description}
              onChange={(e) => setAddBalanceForm({ ...addBalanceForm, description: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setAddBalanceOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={addBalanceMutation.isPending}>
              {addBalanceMutation.isPending ? 'Posting...' : 'Post Balance Addition'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Account Full Details Modal */}
      <Modal
        open={!!detailAccountId}
        onClose={() => setDetailAccountId(null)}
        title={
          detailAccount
            ? `${detailAccount.accountName} (${detailAccount.accountCode})`
            : 'Company Account Details'
        }
        maxWidth="max-w-3xl"
      >
        {detailLoading || !detailAccount ? (
          <LoadingState label="Loading account details..." />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#08732F]/20 bg-[#F2F5F1]/80 dark:bg-muted/30 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#08732F] text-white">
                  {getAccountIcon(detailAccount.accountType)}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#08732F] dark:text-emerald-400">
                      {detailAccount.accountCode}
                    </span>
                    <Badge variant={detailAccount.accountType === 'CASH' ? 'warning' : 'default'}>
                      {detailAccount.accountType}
                    </Badge>
                    <StatusBadge status={detailAccount.status} />
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-foreground">{detailAccount.accountName}</h3>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canCreate && detailAccount.status === 'ACTIVE' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      const id = detailAccount._id;
                      setDetailAccountId(null);
                      openAddBalanceFor(id);
                    }}
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Add Balance
                  </Button>
                )}
                {canTransfer && detailAccount.status === 'ACTIVE' && (
                  <Button
                    size="sm"
                    variant="accent"
                    onClick={() => {
                      const id = detailAccount._id;
                      setDetailAccountId(null);
                      setTransferForm((prev) => ({ ...prev, sourceAccountId: id }));
                      setTransferOpen(true);
                    }}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    Transfer
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const id = detailAccount._id;
                    setDetailAccountId(null);
                    setStatementAccountId(id);
                  }}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Full Statement
                </Button>
              </div>
            </div>

            {/* Balance Breakdown */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#08732F]/25 bg-[#08732F]/5 p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Current Ledger Balance
                </span>
                <p className="mt-1 text-xl font-bold tabular-nums text-[#08732F] dark:text-emerald-300">
                  {formatINR(detailAccount.currentBalanceMinor, detailAccount.currency)}
                </p>
              </div>
              <div className="rounded-xl border border-border p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Opening Balance
                </span>
                <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                  {formatINR(detailAccount.openingBalanceMinor, detailAccount.currency)}
                </p>
              </div>
              <div className="rounded-xl border border-border p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Net Movement
                </span>
                <p
                  className={`mt-1 text-xl font-bold tabular-nums ${
                    (detailAccount.currentBalanceMinor || 0) - (detailAccount.openingBalanceMinor || 0) >= 0
                      ? 'text-[#15803D] dark:text-emerald-400'
                      : 'text-[#DC2626]'
                  }`}
                >
                  {formatINR(
                    (detailAccount.currentBalanceMinor || 0) - (detailAccount.openingBalanceMinor || 0),
                    detailAccount.currency
                  )}
                </p>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="grid gap-3 rounded-xl border border-border/80 bg-card p-4 text-xs sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2 sm:border-b-0 sm:pb-0">
                <span className="text-muted-foreground">Institution / Bank</span>
                <span className="font-semibold text-foreground">
                  {detailAccount.bankName || (detailAccount.accountType === 'CASH' ? 'Internal Cash Vault' : '—')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Account Number / Ref</span>
                <span className="font-mono font-semibold text-foreground">
                  {detailAccount.accountNumber || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2 sm:border-b-0 sm:pb-0">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" />
                  Created At
                </span>
                <span className="font-medium text-foreground">{formatDateTime(detailAccount.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" />
                  Last Updated
                </span>
                <span className="font-medium text-foreground">{formatDateTime(detailAccount.updatedAt)}</span>
              </div>
            </div>

            {/* Recent Ledger Activity */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Recent Ledger Activity
              </h4>
              <DataTable
                isLoading={detailStatementLoading}
                data={detailStatement?.data || []}
                keyExtractor={(e: any) => e._id}
                emptyTitle="No ledger entries yet"
                columns={[
                  { key: 'date', header: 'Date', render: (e: any) => formatDateTime(e.transactionDate) },
                  {
                    key: 'txn',
                    header: 'Txn #',
                    render: (e: any) => (
                      <span className="font-mono text-xs">{e.transactionId?.transactionNumber || e.entryNumber}</span>
                    )
                  },
                  { key: 'desc', header: 'Description', render: (e: any) => e.description },
                  {
                    key: 'dr',
                    header: 'Debit (+)',
                    render: (e: any) =>
                      e.debitMinor > 0 ? <span className="font-medium text-[#15803D]">{formatINR(e.debitMinor)}</span> : '—'
                  },
                  {
                    key: 'cr',
                    header: 'Credit (-)',
                    render: (e: any) =>
                      e.creditMinor > 0 ? <span className="font-medium text-[#DC2626]">{formatINR(e.creditMinor)}</span> : '—'
                  }
                ]}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
