import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CreditCard, Send, ShieldCheck, Wallet } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatINR, majorToMinor } from '../../utils/format';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Textarea
} from '../../components/ui/Primitives';
import { PageHeader } from '../../components/common/CommonComponents';

const PURPOSE_CATEGORIES = [
  'General Spend',
  'Vendor / Supplier Payment',
  'Travel & Transport',
  'Accommodation / Stay',
  'Software / Operations',
  'Other'
];

export function SpendRequestPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [amountMajor, setAmountMajor] = useState('');
  const [category, setCategory] = useState('General Spend');
  const [recipient, setRecipient] = useState('');
  const [remarks, setRemarks] = useState('');

  const { data: wallet } = useQuery({
    queryKey: ['my-wallet'],
    queryFn: crmApi.getMyWallet
  });

  const requestedMinor = majorToMinor(amountMajor || '0');
  const availableMinor = wallet?.totalAvailableSpendingPowerMinor ?? 0;
  const exceedsPower = requestedMinor > availableMinor;

  const mutation = useMutation({
    mutationFn: () =>
      crmApi.createBooking({
        bookingType: 'GENERAL',
        remarks: remarks.trim(),
        serviceDetails: {
          category,
          recipient: recipient.trim() || undefined,
          remarks: remarks.trim()
        },
        supplierDetails: recipient.trim() ? { supplierName: recipient.trim() } : undefined,
        bookingAmountMinor: requestedMinor
      }),
    onSuccess: (req) => {
      qc.invalidateQueries({ queryKey: ['my-wallet'] });
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['client-dashboard'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      if (req.bookingStatus === 'CONFIRMED') {
        toast({
          type: 'success',
          title: `Fund request ${req.bookingCode} auto-approved & processed`,
          message: 'Amount has been deducted from the company account and charged to your wallet.'
        });
      } else {
        toast({
          type: 'success',
          title: `Fund request ${req.bookingCode} submitted`,
          message: 'Your spending power has been reserved pending Accounts/Admin approval.'
        });
      }
      navigate('/client/bookings');
    },
    onError: (err) =>
      toast({ type: 'error', title: 'Request failed', message: extractErrorMessage(err) })
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Use Funds / Spend Request"
        description="Use your prepaid balance and assigned credit limit for any approved business purpose. Remarks are mandatory."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Form Card */}
        <Card className="lg:col-span-7">
          <div className="flex h-1 w-full">
            <div className="w-4/5 bg-[#08732F]" />
            <div className="w-1/5 bg-[#F58220]" />
          </div>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-[#08732F] dark:text-emerald-400" />
              Request Company Funds
            </CardTitle>
            <CardDescription>
              Specify the amount and mandatory remarks explaining what these funds are used for.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (remarks.trim().length < 3) {
                  toast({
                    type: 'error',
                    title: 'Remarks required',
                    message: 'Please enter at least 3 characters explaining the purpose.'
                  });
                  return;
                }
                mutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="spend-amount">Amount to Use (INR) *</Label>
                  <Input
                    id="spend-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={amountMajor}
                    onChange={(e) => setAmountMajor(e.target.value)}
                    placeholder="e.g. 15000"
                  />
                  {exceedsPower && (
                    <p className="flex items-center gap-1 text-xs font-medium text-[#DC2626]">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Exceeds available spending power ({formatINR(availableMinor)})
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="spend-category">Category / Tag (Optional)</Label>
                  <Select
                    id="spend-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {PURPOSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="spend-recipient">Vendor / Beneficiary / Payee (Optional)</Label>
                <Input
                  id="spend-recipient"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="e.g. Supplier name, airline, hotel, or merchant"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="spend-remarks">
                    Remarks / Purpose <span className="text-[#DC2626]">* (Mandatory)</span>
                  </Label>
                  <span className="text-[11px] text-muted-foreground">
                    {remarks.trim().length}/500
                  </span>
                </div>
                <Textarea
                  id="spend-remarks"
                  required
                  minLength={3}
                  maxLength={500}
                  rows={4}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Clearly describe what you are using these funds for (e.g., Client visit expenses, vendor invoice settlement, travel ticket, etc.)"
                />
                <p className="text-[11px] text-muted-foreground">
                  Remarks are recorded permanently on the ledger transaction and audit trail.
                </p>
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  size="lg"
                  disabled={mutation.isPending || exceedsPower || requestedMinor <= 0 || remarks.trim().length < 3}
                >
                  <Send className="h-4 w-4" />
                  {mutation.isPending ? 'Submitting Request...' : 'Submit Fund Usage Request'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Live Spending Power Card */}
        <Card className="lg:col-span-5 h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-[#F58220]" />
              Live Spending Power
            </CardTitle>
            <CardDescription>
              Prepaid funds are consumed first, followed by your assigned credit limit.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl border bg-[#F2F5F1]/70 dark:bg-muted/30 px-3.5 py-2.5">
              <span className="text-muted-foreground">Available Prepaid</span>
              <span className="font-semibold tabular-nums text-[#15803D] dark:text-emerald-400">
                {formatINR(wallet?.prepaidBalanceMinor)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border bg-[#F2F5F1]/70 dark:bg-muted/30 px-3.5 py-2.5">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <CreditCard className="h-3.5 w-3.5" />
                Available Credit
              </span>
              <span className="font-semibold tabular-nums">
                {formatINR(wallet?.availableCreditMinor)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border bg-[#F2F5F1]/70 dark:bg-muted/30 px-3.5 py-2.5">
              <span className="text-muted-foreground">Active Reserved Holds</span>
              <span className="font-semibold tabular-nums text-[#F58220]">
                {formatINR(wallet?.reservedAmountMinor)}
              </span>
            </div>
            <div className="rounded-xl border border-[#08732F]/25 bg-[#08732F]/8 dark:bg-emerald-500/10 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#08732F] dark:text-emerald-300">
                  Total Spending Power
                </span>
                <ShieldCheck className="h-4 w-4 text-[#08732F] dark:text-emerald-300" />
              </div>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#08732F] dark:text-emerald-300">
                {formatINR(availableMinor)}
              </p>
              {requestedMinor > 0 && !exceedsPower && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Remaining after request:{' '}
                  <strong className="tabular-nums text-foreground">
                    {formatINR(availableMinor - requestedMinor)}
                  </strong>
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
