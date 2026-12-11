import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  UserCircle
} from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import { crmApi } from '../../services/crmApi';
import { useAuth } from '../../hooks/useAuth';
import { isStaffRole } from '../../types';
import { useToast } from '../../hooks/useToast';
import { formatDateTime } from '../../utils/format';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label
} from '../../components/ui/Primitives';
import { PageHeader, StatusBadge } from '../../components/common/CommonComponents';

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  const { data: clientProfile } = useQuery({
    queryKey: ['my-client-profile-card'],
    queryFn: crmApi.getMyClientProfile,
    enabled: user?.role === 'CLIENT'
  });

  const initials = useMemo(() => {
    const parts = (user?.name || user?.role || 'U').split(' ').filter(Boolean);
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('');
  }, [user]);

  const passwordRules = useMemo(
    () => [
      { label: 'At least 8 characters', ok: newPassword.length >= 8 },
      { label: 'One uppercase letter (A-Z)', ok: /[A-Z]/.test(newPassword) },
      { label: 'One lowercase letter (a-z)', ok: /[a-z]/.test(newPassword) },
      { label: 'One number (0-9)', ok: /[0-9]/.test(newPassword) },
      {
        label: 'Matches confirmation',
        ok: newPassword.length > 0 && newPassword === confirmPassword
      }
    ],
    [newPassword, confirmPassword]
  );

  const allRulesValid = passwordRules.every((r) => r.ok);

  const profileMutation = useMutation({
    mutationFn: () => api.patch('/auth/profile', { name }),
    onSuccess: async () => {
      await refreshUser();
      toast({ type: 'success', title: 'Profile updated successfully' });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const passwordMutation = useMutation({
    mutationFn: () => {
      if (newPassword !== confirmPassword) {
        throw new Error('New password and confirmation do not match');
      }
      return api.post('/auth/change-password', { currentPassword, newPassword });
    },
    onSuccess: () => {
      toast({ type: 'success', title: 'Password updated successfully' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (err) =>
      toast({ type: 'error', title: 'Password change failed', message: extractErrorMessage(err) })
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile & Security"
        description="Manage your account identity, view portal permissions, and keep your credentials secure."
      />

      {/* Identity Hero Card */}
      <Card className="overflow-hidden">
        <div className="flex h-1.5 w-full">
          <div className="w-4/5 bg-[#08732F]" />
          <div className="w-1/5 bg-[#F58220]" />
        </div>
        <CardContent className="p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#F58220] text-xl font-bold text-white shadow-md ring-4 ring-[#08732F]/15">
                {initials}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold tracking-tight text-foreground">{user?.name}</h2>
                  <Badge variant={isStaffRole(user?.role) ? 'warning' : 'default'}>
                    {user?.role}
                  </Badge>
                  <StatusBadge status={user?.status} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-[#08732F] dark:text-emerald-400" />
                    {user?.email}
                  </span>
                  {user?.role !== 'CLIENT' && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#F58220]" />
                      Last login: {formatDateTime(user?.lastLoginAt)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {clientProfile?.client && (
              <div className="rounded-xl border border-border/80 bg-[#F2F5F1]/70 dark:bg-muted/30 px-4 py-3 text-xs space-y-1">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Building2 className="h-3.5 w-3.5 text-[#08732F]" />
                  <span>
                    {clientProfile.client.companyName || clientProfile.client.clientName} (
                    <span className="font-mono">{clientProfile.client.clientCode}</span>)
                  </span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="h-3.5 w-3.5" />
                  <span>{clientProfile.client.phone}</span>
                </div>
              </div>
            )}
          </div>

          {user && isStaffRole(user.role) && (
            <div className="mt-5 border-t border-border/70 pt-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Shield className="h-3.5 w-3.5 text-[#08732F] dark:text-emerald-400" />
                <span>Granted Permissions ({(user.permissions || []).length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(user.permissions || []).length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    No operational permissions assigned. Contact an Admin.
                  </span>
                ) : (
                  user.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="rounded-lg border border-[#08732F]/20 bg-[#08732F]/8 dark:bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-medium text-[#08732F] dark:text-emerald-300"
                    >
                      {perm}
                    </span>
                  ))
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Two-Column Forms */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCircle className="h-5 w-5 text-[#08732F] dark:text-emerald-400" />
              Profile Information
            </CardTitle>
            <CardDescription>
              Update your display name shown in audit logs and dashboard headers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                profileMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label>Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input disabled value={user?.email || ''} className="pl-9 bg-muted/40" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Portal Role</Label>
                  <Input disabled value={user?.role || ''} className="bg-muted/40 font-semibold" />
                </div>
                <div className="space-y-1.5">
                  <Label>Account Status</Label>
                  <Input disabled value={user?.status || ''} className="bg-muted/40 font-semibold" />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="full-name">Full Name</Label>
                <Input
                  id="full-name"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                />
              </div>

              <div className="pt-1">
                <Button type="submit" disabled={profileMutation.isPending}>
                  {profileMutation.isPending ? 'Saving...' : 'Save Profile Changes'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#F58220]" />
              Security & Password
            </CardTitle>
            <CardDescription>
              Changing your password revokes all existing refresh sessions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                passwordMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="current-pass">Current Password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="current-pass"
                    type={showCurrent ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="pl-9 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  >
                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="new-pass">New Password</Label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="new-pass"
                      type={showNew ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password"
                      className="pl-9 pr-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((v) => !v)}
                      className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    >
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-pass">Confirm Password</Label>
                  <Input
                    id="confirm-pass"
                    type={showNew ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                  />
                </div>
              </div>

              {/* Password Strength Checklist */}
              <div className="rounded-xl border border-border/70 bg-[#F2F5F1]/70 dark:bg-muted/30 p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Password Requirements
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {passwordRules.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 text-xs ${
                        rule.ok
                          ? 'font-medium text-[#15803D] dark:text-emerald-400'
                          : 'text-muted-foreground'
                      }`}
                    >
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          rule.ok ? 'text-[#15803D] dark:text-emerald-400' : 'text-muted-foreground/50'
                        }`}
                      />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <Button
                type="submit"
                variant="accent"
                disabled={passwordMutation.isPending || !currentPassword || !allRulesValid}
              >
                {passwordMutation.isPending ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
