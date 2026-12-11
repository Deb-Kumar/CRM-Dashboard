import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Landmark,
  Users,
  UserCog,
  Wallet,
  Send,
  CalendarCheck,
  ArrowDownToLine,
  CreditCard,
  FileBarChart2,
  ShieldCheck,
  Settings,
  Bell,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ArrowLeftRight,
  FileText,
  CheckSquare,
  ChevronRight,
  Clock
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isStaffRole } from '../types';
import { useTheme } from '../hooks/useTheme';
import { cn } from '../components/ui/Primitives';
import { ConfirmDialog } from '../components/common/CommonComponents';
import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedDate = useMemo(
    () =>
      now.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }),
    [now]
  );

  const formattedTime = useMemo(
    () =>
      now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      }),
    [now]
  );

  const { data: unreadCountData } = useQuery({
    queryKey: ['notifications-unread-count', user?.id],
    queryFn: async () => {
      try {
        const res = await api.get('/notifications/unread-count');
        return res.data.data?.count ?? 0;
      } catch {
        return 0;
      }
    },
    enabled: !!user,
    refetchInterval: 2000
  });

  const navItems: NavItem[] = useMemo(() => {
    if (!user) return [];
    if (user.role === 'ADMIN') {
      return [
        { label: 'Dashboard', to: '/admin/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { label: 'Company Accounts', to: '/admin/company-accounts', icon: <Landmark className="h-4 w-4" /> },
        { label: 'Accounts Users', to: '/admin/accounts-users', icon: <UserCog className="h-4 w-4" /> },
        { label: 'Clients', to: '/admin/clients', icon: <Users className="h-4 w-4" /> },
        { label: 'Financial Mgmt', to: '/admin/financials', icon: <Wallet className="h-4 w-4" /> },
        { label: 'Bookings', to: '/admin/bookings', icon: <CalendarCheck className="h-4 w-4" /> },
        { label: 'Transactions', to: '/admin/transactions', icon: <ArrowLeftRight className="h-4 w-4" /> },
        { label: 'Deposits', to: '/admin/deposits', icon: <ArrowDownToLine className="h-4 w-4" /> },
        { label: 'Reports', to: '/admin/reports', icon: <FileBarChart2 className="h-4 w-4" /> },
        { label: 'Audit Logs', to: '/admin/audit-logs', icon: <ShieldCheck className="h-4 w-4" /> },
        { label: 'Settings', to: '/admin/settings', icon: <Settings className="h-4 w-4" /> }
      ];
    }
    if (isStaffRole(user.role)) {
      return [
        { label: 'Dashboard', to: '/accounts/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
        { label: 'Company Accounts', to: '/accounts/company-accounts', icon: <Landmark className="h-4 w-4" /> },
        { label: 'Deposits', to: '/accounts/deposits', icon: <ArrowDownToLine className="h-4 w-4" /> },
        { label: 'Client Financials', to: '/accounts/client-financials', icon: <Users className="h-4 w-4" /> },
        { label: 'Fund Requests', to: '/accounts/booking-payments', icon: <CreditCard className="h-4 w-4" /> },
        { label: 'Transactions', to: '/accounts/transactions', icon: <ArrowLeftRight className="h-4 w-4" /> },
        { label: 'Reports', to: '/accounts/reports', icon: <FileBarChart2 className="h-4 w-4" /> },
        { label: 'Reconciliation', to: '/accounts/reconciliation', icon: <CheckSquare className="h-4 w-4" /> }
      ];
    }
    return [
      { label: 'Dashboard', to: '/client/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
      { label: 'My Wallet', to: '/client/wallet', icon: <Wallet className="h-4 w-4" /> },
      { label: 'Use Funds', to: '/client/spend-request', icon: <Send className="h-4 w-4" /> },
      { label: 'My Requests', to: '/client/bookings', icon: <CalendarCheck className="h-4 w-4" /> },
      { label: 'Deposits', to: '/client/deposits', icon: <ArrowDownToLine className="h-4 w-4" /> },
      { label: 'Transactions', to: '/client/transactions', icon: <ArrowLeftRight className="h-4 w-4" /> }
    ];
  }, [user]);

  const breadcrumbs = useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    return parts.map((part, idx) => ({
      label: part.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      path: '/' + parts.slice(0, idx + 1).join('/')
    }));
  }, [location.pathname]);

  const userInitials = useMemo(() => {
    const parts = (user?.name || user?.role || 'U').split(' ').filter(Boolean);
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('');
  }, [user]);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      setLogoutConfirmOpen(false);
      navigate('/login');
    } finally {
      setSigningOut(false);
    }
  };

  const notificationsRoute =
    user?.role === 'ADMIN'
      ? '/admin/notifications'
      : isStaffRole(user?.role)
        ? '/accounts/notifications'
        : '/client/notifications';

  const profileRoute =
    user?.role === 'ADMIN'
      ? '/admin/profile'
      : isStaffRole(user?.role)
        ? '/accounts/profile'
        : '/client/profile';

  const isProfileActive = location.pathname === profileRoute;

  return (
    <div className="flex min-h-screen bg-background">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/45 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Primary Green Sidebar Navigation (#08732F) with White Icons & Labels */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col bg-[#08732F] text-white shadow-lg transition-transform duration-200 lg:sticky lg:top-0 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/15 px-4">
          <Link to="/" className="flex items-center gap-2.5 font-bold tracking-tight text-white">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#08732F] shadow-sm font-extrabold text-xs">
              N82
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-white">NEED82 CRM</span>
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/80">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#F58220]" />
                {user?.role} PORTAL
              </span>
            </div>
          </Link>
          <button
            type="button"
            className="rounded-lg p-1 text-white/80 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-white text-[#08732F] shadow-sm font-semibold'
                    : 'text-white/90 hover:bg-white/12 hover:text-white'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('shrink-0', isActive ? 'text-[#F58220]' : 'text-white')}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/15 p-3">
          <Link
            to={profileRoute}
            onClick={() => setSidebarOpen(false)}
            className={cn(
              'mb-2.5 flex items-center gap-2.5 rounded-xl px-3 py-2.5 transition-all',
              isProfileActive
                ? 'bg-white text-[#08732F] shadow-sm'
                : 'bg-white/10 text-white hover:bg-white/20'
            )}
            title="Open Profile & Security"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F58220] text-xs font-bold text-white ring-2 ring-white/25 shadow-sm">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className={cn('truncate text-xs font-semibold', isProfileActive ? 'text-[#08732F]' : 'text-white')}>
                {user?.name}
              </p>
              <p className={cn('truncate text-[11px]', isProfileActive ? 'text-[#647067]' : 'text-white/75')}>
                {user?.email}
              </p>
            </div>
            <ChevronRight
              className={cn(
                'h-4 w-4 shrink-0 transition-transform',
                isProfileActive ? 'text-[#F58220]' : 'text-white/70'
              )}
            />
          </Link>
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/90 transition-colors hover:bg-white/15 hover:text-white"
          >
            <LogOut className="h-4 w-4 text-[#F58220]" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-card/95 px-4 shadow-sm backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-1.5 text-foreground hover:bg-accent lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              {breadcrumbs.map((bc, idx) => (
                <React.Fragment key={bc.path}>
                  {idx > 0 && <span className="text-border">/</span>}
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-foreground'
                        : 'text-muted-foreground'
                    }
                  >
                    {bc.label}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="hidden items-center gap-2 rounded-lg border border-border/80 bg-[#F2F5F1]/80 dark:bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground sm:inline-flex"
              aria-label="Current date and time"
            >
              <Clock className="h-3.5 w-3.5 text-[#08732F] dark:text-emerald-400" />
              <span>{formattedDate}</span>
              <span className="text-border">|</span>
              <span className="font-mono font-semibold tabular-nums text-[#08732F] dark:text-emerald-300">
                {formattedTime}
              </span>
            </div>
            <Link
              to={notificationsRoute}
              className="relative rounded-lg border border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-accent hover:text-foreground"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {typeof unreadCountData === 'number' && unreadCountData > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F58220] px-1 text-[10px] font-bold text-white shadow-sm">
                  {unreadCountData > 99 ? '99+' : unreadCountData}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-accent hover:text-foreground"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={handleLogout}
        title="Confirm Sign Out"
        description="Are you sure you want to end your current session? You will need to sign in again to access your portal."
        confirmLabel="Sign out"
        destructive
        loading={signingOut}
      />
    </div>
  );
}
