import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Lock,
  Mail,
  Moon,
  Plane,
  ShieldCheck,
  Sun,
  Wallet
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { Button, Input, Label } from '../../components/ui/Primitives';
import { extractErrorMessage } from '../../services/api';
import { isStaffRole } from '../../types';

export function LoginPage() {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      if (user.role === 'ADMIN') navigate('/admin/dashboard', { replace: true });
      else if (isStaffRole(user.role)) navigate('/accounts/dashboard', { replace: true });
      else navigate('/client/dashboard', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[#F2F5F1] dark:bg-background lg:h-screen lg:overflow-hidden lg:grid-cols-12">
      {/* Left Brand Showcase Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#08732F] p-7 text-white lg:col-span-5 lg:flex xl:p-10">
        {/* Subtle decorative background rings */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/5 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-28 -left-20 h-96 w-96 rounded-full bg-[#F58220]/15 blur-3xl" />

        {/* Top Brand Identity */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#08732F] shadow-md">
            <Landmark className="h-6 w-6" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-white">NEED82 CRM</span>
            <span className="flex items-center gap-1.5 text-xs font-medium text-white/80">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#F58220]" />
              Travel-Finance Platform
            </span>
          </div>
        </div>

        {/* Center Value Proposition */}
        <div className="relative z-10 my-auto space-y-5 py-3">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white">
              <span className="h-2 w-2 rounded-full bg-[#F58220]" />
              Double-Entry Financial Control
            </div>
            <h1 className="text-2xl font-bold leading-tight tracking-tight xl:text-3xl">
              Treasury, Client Wallets & Booking Operations in One Ledger.
            </h1>
            <p className="max-w-md text-xs leading-relaxed text-white/80 xl:text-sm">
              Manage multi-account company liquidity, prepaid and credit client balances, and
              hotel or flight booking workflows with full audit traceability.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
              <div className="rounded-lg bg-[#F58220] p-1.5 text-white shrink-0">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold xl:text-sm">Balanced Ledger & Credit Controls</h3>
                <p className="mt-0.5 text-[11px] text-white/75 xl:text-xs">
                  Minor-unit arithmetic, ACID transactions, and automatic prepaid-first allocation.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
              <div className="rounded-lg bg-white/15 p-1.5 text-white shrink-0">
                <Plane className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold xl:text-sm">Decoupled Bookings & Supplier Payouts</h3>
                <p className="mt-0.5 text-[11px] text-white/75 xl:text-xs">
                  Separate client billing, supplier payables, deposits, and bank reconciliation.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
              <div className="rounded-lg bg-white/15 p-1.5 text-white shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold xl:text-sm">Maker-Checker & Role Isolation</h3>
                <p className="mt-0.5 text-[11px] text-white/75 xl:text-xs">
                  Strict RBAC permissions and immutable audit trails across Admin, Accounts, and Client portals.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Strip */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-4 text-xs text-white/75">
          <span>Admin · Accounts · Client Portals</span>
          <span className="font-medium text-white">INR Minor-Unit Ledger</span>
        </div>
      </div>

      {/* Right Authentication Area */}
      <div className="relative flex flex-col justify-between p-5 sm:p-7 lg:col-span-7 lg:p-8">
        {/* Top bar (Mobile brand + Theme toggle) */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#08732F] text-white shadow-sm">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <span className="text-sm font-bold text-[#17231B] dark:text-foreground">NEED82 CRM</span>
              <span className="block text-[10px] font-medium text-[#647067] dark:text-muted-foreground">
                Travel-Finance Platform
              </span>
            </div>
          </div>
          <div className="hidden lg:block" />

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground shadow-sm transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Toggle theme"
          >
            {theme === 'light' ? (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span>Dark Mode</span>
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span>Light Mode</span>
              </>
            )}
          </button>
        </div>

        {/* Centered Login Card */}
        <div className="mx-auto my-auto w-full max-w-md py-2">
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-lg">
            {/* Brand top accent strip */}
            <div className="flex h-1.5 w-full">
              <div className="w-4/5 bg-[#08732F]" />
              <div className="w-1/5 bg-[#F58220]" />
            </div>

            <div className="p-6 sm:p-7">
              <div className="mb-5">
                <h2 className="text-2xl font-bold tracking-tight text-foreground">Welcome back</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Sign in with your credentials to access your role workspace.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                    {error}
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="h-11 rounded-xl pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-11 rounded-xl pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-3 rounded p-0.5 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="h-11 w-full rounded-xl text-sm font-semibold"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign In to Portal
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>
            </div>
          </div>
        </div>

        {/* Bottom Copyright / Compliance Notice */}
        <p className="text-center text-xs text-muted-foreground">
          Protected by JWT token rotation, role-based permissions, and immutable audit logging.
        </p>
      </div>
    </div>
  );
}
