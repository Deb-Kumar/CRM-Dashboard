import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  KeyRound,
  LayoutGrid,
  List,
  Mail,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  UserCog,
  Users,
  X
} from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime } from '../../utils/format';
import { isStaffRole } from '../../types';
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

const ALL_PERMISSIONS = [
  'accounts:read',
  'accounts:create',
  'accounts:transfer',
  'deposits:read',
  'deposits:verify',
  'clients:read',
  'clients:repayment',
  'clients:adjustment_request',
  'clients:auto_approve_config',
  'bookings:read',
  'bookings:approve',
  'payments:manage',
  'transactions:read',
  'reports:export',
  'reconciliation:manage'
];

function PermissionChecklist({
  selected,
  onChange,
  title = 'Granular Financial Permissions'
}: {
  selected: string[];
  onChange: (next: string[]) => void;
  title?: string;
}) {
  const allGranted = ALL_PERMISSIONS.every((p) => selected.includes(p));

  const togglePerm = (perm: string) => {
    if (selected.includes(perm)) onChange(selected.filter((p) => p !== perm));
    else onChange([...selected, perm]);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label>{title}</Label>
          <span className="rounded-full bg-[#08732F]/10 px-2 py-0.5 text-[11px] font-semibold text-[#08732F] dark:text-emerald-300">
            {selected.length} / {ALL_PERMISSIONS.length}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={
            allGranted
              ? 'h-7 border-[#DC2626]/35 bg-[#DC2626]/10 px-2.5 text-xs text-[#DC2626] hover:bg-[#DC2626] hover:text-white'
              : 'h-7 border-[#15803D]/35 bg-[#15803D]/12 px-2.5 text-xs text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
          }
          onClick={() => onChange(allGranted ? [] : [...ALL_PERMISSIONS])}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {allGranted ? 'Revoke All' : 'Grant All'}
        </Button>
      </div>
      <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
        {ALL_PERMISSIONS.map((p) => (
          <label key={p} className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={selected.includes(p)}
              onChange={() => togglePerm(p)}
            />
            <span className="font-mono text-[11px]">{p}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function AccountsUsersPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'ACCOUNTS',
    permissions: ALL_PERMISSIONS
  });

  const [permTarget, setPermTarget] = useState<any>(null);
  const [selectedRoleForEdit, setSelectedRoleForEdit] = useState<string>('ACCOUNTS');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');

  const [resetTarget, setResetTarget] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetReason, setResetReason] = useState('');

  const [activityTarget, setActivityTarget] = useState<any>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['users', roleFilter, statusFilter, page],
    queryFn: () =>
      crmApi.getUsers({
        role: roleFilter || undefined,
        excludeRole: roleFilter ? undefined : 'ADMIN,CLIENT',
        status: statusFilter || undefined,
        page,
        limit: 24
      })
  });

  const { data: savedRoles = [] } = useQuery({
    queryKey: ['user-roles'],
    queryFn: () => crmApi.getRoles()
  });

  const { data: activityData, isLoading: activityLoading } = useQuery({
    queryKey: ['user-activity', activityTarget?._id],
    queryFn: () => crmApi.getUserActivity(activityTarget._id),
    enabled: !!activityTarget
  });

  const rawUsers: any[] = useMemo(
    () => (data?.data || []).filter((u: any) => isStaffRole(u.role)),
    [data]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rawUsers;
    return rawUsers.filter(
      (u) =>
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.role || '').toLowerCase().includes(q)
    );
  }, [rawUsers, search]);

  const stats = useMemo(() => {
    const total = data?.meta?.total ?? rawUsers.length;
    const accountsCount = rawUsers.filter((u) => isStaffRole(u.role)).length;
    const adminCount = rawUsers.filter((u) => u.role === 'ADMIN').length;
    const activeCount = rawUsers.filter((u) => u.status === 'ACTIVE').length;
    return { total, accountsCount, adminCount, activeCount };
  }, [data, rawUsers]);

  const roleList: any[] = useMemo(() => {
    if (savedRoles.length > 0) return savedRoles;
    return [
      { name: 'ACCOUNTS', label: 'ACCOUNTS', defaultPermissions: ALL_PERMISSIONS, isSystem: true },
      { name: 'ADMIN', label: 'ADMIN', defaultPermissions: [], isSystem: true }
    ];
  }, [savedRoles]);

  const customRoles = useMemo(() => roleList.filter((r) => !r.isSystem), [roleList]);

  const hasActiveFilters = Boolean(search || roleFilter || statusFilter);

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const createMutation = useMutation({
    mutationFn: () => crmApi.createUser(form),
    onSuccess: () => {
      toast({ type: 'success', title: 'Staff user created' });
      qc.invalidateQueries({ queryKey: ['users'] });
      setCreateOpen(false);
      setForm({ name: '', email: '', password: '', role: 'ACCOUNTS', permissions: ALL_PERMISSIONS });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const createRoleMutation = useMutation({
    mutationFn: () => crmApi.createRole({ name: newRoleName }),
    onSuccess: (createdRole: any) => {
      toast({
        type: 'success',
        title: 'Custom role saved',
        message: `Role "${createdRole.name}" is now available for assignment.`
      });
      qc.invalidateQueries({ queryKey: ['user-roles'] });
      setRoleModalOpen(false);
      setNewRoleName('');
      if (createOpen) {
        setForm((prev) => ({
          ...prev,
          role: createdRole.name
        }));
      }
      if (permTarget) {
        setSelectedRoleForEdit(createdRole.name);
      }
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const updatePermsMutation = useMutation({
    mutationFn: () =>
      crmApi.updateUser(permTarget._id, {
        role: selectedRoleForEdit,
        permissions: selectedRoleForEdit === 'ADMIN' ? [] : selectedPerms
      }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Role & permissions updated' });
      qc.invalidateQueries({ queryKey: ['users'] });
      setPermTarget(null);
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (u: any) =>
      crmApi.updateUser(u._id, { status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
    onSuccess: () => {
      toast({ type: 'success', title: 'User status updated' });
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const resetMutation = useMutation({
    mutationFn: () =>
      crmApi.resetUserPassword(resetTarget._id, { newPassword, reason: resetReason }),
    onSuccess: () => {
      toast({ type: 'success', title: 'Password reset and sessions revoked' });
      setResetTarget(null);
      setNewPassword('');
      setResetReason('');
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

  const roleBadgeVariant = (role: string): 'default' | 'warning' | 'secondary' => {
    if (role === 'ADMIN') return 'default';
    if (isStaffRole(role)) return 'warning';
    return 'secondary';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts & Staff User Management"
        description="Create Accounts officers, configure granular financial permissions, and manage portal access."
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
              Add Staff User
            </Button>
          </div>
        }
      />

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Staff Officers"
          value={stats.total}
          subtitle="Accounts & custom staff roles"
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          title="Active Staff"
          value={stats.activeCount}
          subtitle="Enabled on current view"
          icon={<Shield className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          title="Custom Staff Roles"
          value={customRoles.length}
          subtitle="Saved in database"
          icon={<UserCog className="h-5 w-5" />}
          tone="warning"
        />
      </div>

      {/* Search & Filter Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Search className="h-3 w-3" />
                Search Users
              </Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Search by name or email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="w-44 space-y-1.5">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                <Filter className="h-3 w-3" />
                Role
              </Label>
              <Select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Roles</option>
                <option value="ACCOUNTS">ACCOUNTS</option>
                {customRoles.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-40 space-y-1.5">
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
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="LOCKED">Locked</option>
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

      {/* Card Grid (Default) or Table View */}
      {isLoading ? (
        <LoadingState label="Loading users..." />
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          title="No matching users"
          description="Try clearing search or changing role/status filters."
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
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredUsers.map((u: any) => (
              <Card
                key={u._id}
                className="flex flex-col justify-between transition-all hover:border-[#08732F]/40 hover:shadow-md"
              >
                <CardContent className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                            u.role === 'ADMIN'
                              ? 'bg-[#08732F] text-white'
                              : isStaffRole(u.role)
                                ? 'bg-[#F58220]/15 text-[#C25E08] dark:text-amber-300'
                                : 'bg-[#08732F]/10 text-[#08732F] dark:bg-emerald-500/15 dark:text-emerald-300'
                          }`}
                        >
                          {getInitials(u.name || 'US')}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Badge variant={roleBadgeVariant(u.role)}>{u.role}</Badge>
                            <StatusBadge status={u.status} />
                          </div>
                          <h3 className="mt-1 truncate text-base font-bold text-foreground">
                            {u.name}
                          </h3>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1.5 border-b border-border/70 pb-3 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2 truncate">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{u.email}</span>
                      </div>
                      <div className="flex items-center gap-2 truncate">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>Last login: {formatDateTime(u.lastLoginAt)}</span>
                      </div>
                    </div>

                    <div className="mt-3 rounded-lg border border-border/60 bg-[#F2F5F1]/70 dark:bg-muted/30 p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-muted-foreground">Access Scope</span>
                        <span className="font-semibold text-foreground">
                          {u.role === 'ADMIN'
                            ? 'Full System Control'
                            : u.role === 'CLIENT'
                              ? 'Client Self-Service'
                              : `${(u.permissions || []).length} / ${ALL_PERMISSIONS.length} permissions`}
                        </span>
                      </div>
                      {isStaffRole(u.role) && (u.permissions || []).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(u.permissions as string[]).slice(0, 4).map((p) => (
                            <span
                              key={p}
                              className="rounded bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground border border-border/60"
                            >
                              {p}
                            </span>
                          ))}
                          {(u.permissions as string[]).length > 4 && (
                            <span className="rounded bg-[#08732F]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#08732F] dark:text-emerald-300">
                              +{(u.permissions as string[]).length - 4} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/70 pt-3">
                    <Button
                      size="sm"
                      className="w-full justify-center"
                      onClick={() => {
                        setPermTarget(u);
                        setSelectedRoleForEdit(u.role);
                        setSelectedPerms(u.permissions || []);
                      }}
                    >
                      <Shield className="h-3.5 w-3.5" />
                      Permissions
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-center border-[#08732F]/30 bg-[#08732F]/10 text-[#08732F] hover:bg-[#08732F] hover:text-white dark:text-emerald-300"
                      onClick={() => setActivityTarget(u)}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Activity
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-center border-[#F58220]/40 bg-[#F58220]/10 text-[#C25E08] hover:bg-[#F58220] hover:text-white dark:text-amber-300"
                      onClick={() => setResetTarget(u)}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Reset Access
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className={`w-full justify-center ${
                        u.status === 'ACTIVE'
                          ? 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white'
                          : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                      }`}
                      onClick={() => toggleStatusMutation.mutate(u)}
                    >
                      {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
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
          data={filteredUsers}
          meta={data?.meta}
          onPageChange={setPage}
          keyExtractor={(u: any) => u._id}
          columns={[
            { key: 'name', header: 'Name', render: (u: any) => <span className="font-medium">{u.name}</span> },
            { key: 'email', header: 'Email', render: (u: any) => u.email },
            { key: 'role', header: 'Role', render: (u: any) => <Badge variant={roleBadgeVariant(u.role)}>{u.role}</Badge> },
            {
              key: 'perms',
              header: 'Permissions',
              render: (u: any) =>
                u.role === 'ADMIN' ? (
                  <span className="text-xs text-muted-foreground">Full Admin Access</span>
                ) : u.role === 'CLIENT' ? (
                  <span className="text-xs text-muted-foreground">Client Self-Service</span>
                ) : (
                  <span className="text-xs">{(u.permissions || []).length} granted</span>
                )
            },
            { key: 'status', header: 'Status', render: (u: any) => <StatusBadge status={u.status} /> },
            { key: 'login', header: 'Last Login', render: (u: any) => formatDateTime(u.lastLoginAt) },
            {
              key: 'actions',
              header: 'Actions',
              render: (u: any) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  {u.role !== 'CLIENT' && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setPermTarget(u);
                        setSelectedRoleForEdit(u.role);
                        setSelectedPerms(u.permissions || []);
                      }}
                    >
                      <Shield className="h-3.5 w-3.5" />
                      {u.role === 'ADMIN' ? 'Role' : 'Permissions'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-[#F58220]/40 bg-[#F58220]/10 text-[#C25E08] hover:bg-[#F58220] hover:text-white dark:text-amber-300"
                    onClick={() => setResetTarget(u)}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Reset Access
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className={
                      u.status === 'ACTIVE'
                        ? 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-white'
                        : 'border-[#15803D]/35 bg-[#15803D]/12 text-[#15803D] hover:bg-[#15803D] hover:text-white dark:text-emerald-300'
                    }
                    onClick={() => toggleStatusMutation.mutate(u)}
                  >
                    {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              )
            }
          ]}
        />
      )}

      {/* Create User Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Staff User" maxWidth="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Full Name</Label>
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Initial Password (8+ chars)</Label>
              <Input
                type="password"
                minLength={8}
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Role</Label>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#08732F] hover:underline dark:text-emerald-400"
                  onClick={() => setRoleModalOpen(true)}
                >
                  <Plus className="h-3 w-3" />
                  Add New Role
                </button>
              </div>
              <Select
                value={form.role}
                onChange={(e) => {
                  const chosen = e.target.value;
                  if (chosen === '__ADD_NEW__') {
                    setRoleModalOpen(true);
                    return;
                  }
                  const roleObj = roleList.find((r) => r.name === chosen);
                  setForm({
                    ...form,
                    role: chosen,
                    permissions:
                      chosen === 'ADMIN'
                        ? []
                        : Array.isArray(roleObj?.defaultPermissions)
                          ? roleObj.defaultPermissions
                          : form.permissions
                  });
                }}
              >
                {roleList.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.label && r.label !== r.name ? `${r.label} (${r.name})` : r.name}
                  </option>
                ))}
                <option value="__ADD_NEW__">+ Add New Role...</option>
              </Select>
            </div>
          </div>
          {isStaffRole(form.role) && (
            <PermissionChecklist
              selected={form.permissions}
              onChange={(next) => setForm({ ...form, permissions: next })}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={createMutation.isPending}>Create User</Button>
          </div>
        </form>
      </Modal>

      {/* Permissions & Role Modal */}
      <Modal
        open={!!permTarget}
        onClose={() => setPermTarget(null)}
        title={`Role & Permissions — ${permTarget?.name}`}
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Assigned Role</Label>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#08732F] hover:underline dark:text-emerald-400"
                onClick={() => setRoleModalOpen(true)}
              >
                <Plus className="h-3 w-3" />
                Add New Role
              </button>
            </div>
            <Select
              value={selectedRoleForEdit}
              onChange={(e) => {
                const chosen = e.target.value;
                if (chosen === '__ADD_NEW__') {
                  setRoleModalOpen(true);
                  return;
                }
                setSelectedRoleForEdit(chosen);
              }}
            >
              {roleList.map((r) => (
                <option key={r.name} value={r.name}>
                  {r.label && r.label !== r.name ? `${r.label} (${r.name})` : r.name}
                </option>
              ))}
              <option value="__ADD_NEW__">+ Add New Role...</option>
            </Select>
          </div>

          {isStaffRole(selectedRoleForEdit) ? (
            <PermissionChecklist selected={selectedPerms} onChange={setSelectedPerms} />
          ) : (
            <p className="rounded-lg border border-border/70 bg-muted/30 p-3 text-xs text-muted-foreground">
              Users with the <span className="font-semibold text-foreground">ADMIN</span> role have unrestricted super-admin access across all modules.
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPermTarget(null)}>Cancel</Button>
            <Button onClick={() => updatePermsMutation.mutate()} disabled={updatePermsMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </div>
      </Modal>

      {/* Add New Custom Role Modal */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title="Add New Staff Role"
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRoleMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Role Name</Label>
            <Input
              required
              minLength={2}
              maxLength={50}
              placeholder="e.g. Finance Manager, Auditor, Operations"
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
            />
            {newRoleName.trim() && (
              <p className="text-[11px] text-muted-foreground">
                Saved role code:{' '}
                <span className="font-mono font-semibold text-[#08732F] dark:text-emerald-400">
                  {newRoleName
                    .trim()
                    .toUpperCase()
                    .replace(/[^A-Z0-9]+/g, '_')
                    .replace(/^_+|_+$/g, '') || '—'}
                </span>
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setRoleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRoleMutation.isPending}>
              Save Role
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={!!resetTarget} onClose={() => setResetTarget(null)} title={`Reset Password — ${resetTarget?.name}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            resetMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>New Temporary Password (8+ chars)</Label>
            <Input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Audit Reason</Label>
            <Input required minLength={3} value={resetReason} onChange={(e) => setResetReason(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
            <Button type="submit" disabled={resetMutation.isPending}>Reset & Revoke Sessions</Button>
          </div>
        </form>
      </Modal>

      {/* Activity & Approval History Modal */}
      <Modal
        open={!!activityTarget}
        onClose={() => setActivityTarget(null)}
        title={`User Activity & Approvals — ${activityTarget?.name}`}
        maxWidth="max-w-3xl"
      >
        {activityLoading ? (
          <LoadingState label="Loading activity..." />
        ) : (
          <div className="space-y-4 text-xs">
            <div>
              <h4 className="mb-2 font-semibold uppercase tracking-wider text-muted-foreground">
                Recent Audit Activity
              </h4>
              {!(activityData?.logs || []).length ? (
                <p className="text-muted-foreground">No audit events recorded for this user yet.</p>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded-lg border divide-y">
                  {activityData.logs.map((l: any) => (
                    <div key={l._id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-semibold">{l.action}</span>{' '}
                        <span className="text-muted-foreground">({l.module})</span>
                      </div>
                      <span className="text-muted-foreground">{formatDateTime(l.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="mb-2 font-semibold uppercase tracking-wider text-muted-foreground">
                Transaction Approvals
              </h4>
              {!(activityData?.approvals || []).length ? (
                <p className="text-muted-foreground">No transaction approvals recorded yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto rounded-lg border divide-y">
                  {activityData.approvals.map((tx: any) => (
                    <div key={tx._id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono font-semibold">{tx.transactionNumber}</span>{' '}
                        <span className="text-muted-foreground">— {tx.description}</span>
                      </div>
                      <span className="text-muted-foreground">{formatDateTime(tx.transactionDate)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
