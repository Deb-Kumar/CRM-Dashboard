import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSpreadsheet, RefreshCw, AlertCircle } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, majorToMinor, minorToMajor } from '../../utils/format';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from '../../components/ui/Primitives';
import { LoadingState, PageHeader } from '../../components/common/CommonComponents';

export function SettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: crmApi.getSettings
  });
  const { data: gsStatus } = useQuery({
    queryKey: ['google-sheets-status'],
    queryFn: crmApi.getGoogleSheetsStatus
  });

  const [companyName, setCompanyName] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [highBookingMajor, setHighBookingMajor] = useState('100000');
  const [highExpenseMajor, setHighExpenseMajor] = useState('25000');
  const [largeTransferMajor, setLargeTransferMajor] = useState('500000');
  const [requireMakerChecker, setRequireMakerChecker] = useState(true);
  const [defaultCreditMajor, setDefaultCreditMajor] = useState('50000');
  const [sheetEnabled, setSheetEnabled] = useState(true);
  const [spreadsheetId, setSpreadsheetId] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [tabName, setTabName] = useState('All Transactions');

  useEffect(() => {
    if (gsStatus) {
      setSheetEnabled(!!gsStatus.enabled);
      setSpreadsheetId(gsStatus.spreadsheetId || '');
      setWebhookUrl(gsStatus.webhookUrl || '');
      setTabName(gsStatus.tabName || 'All Transactions');
    }
  }, [gsStatus]);

  useEffect(() => {
    if (data?.settings) {
      const s = data.settings;
      setCompanyName(s.companyProfile?.name || '');
      setCompanyEmail(s.companyProfile?.email || '');
      setHighBookingMajor(minorToMajor(s.approvalThresholds?.highValueBookingMinor));
      setHighExpenseMajor(minorToMajor(s.approvalThresholds?.highValueExpenseMinor));
      setLargeTransferMajor(minorToMajor(s.approvalThresholds?.largeTransferMinor));
      setRequireMakerChecker(!!s.approvalThresholds?.requireMakerChecker);
      setDefaultCreditMajor(minorToMajor(s.creditPolicies?.defaultCreditLimitMinor));
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      crmApi.updateSettings({
        companyProfile: { name: companyName, email: companyEmail },
        approvalThresholds: {
          highValueBookingMinor: majorToMinor(highBookingMajor),
          highValueExpenseMinor: majorToMinor(highExpenseMajor),
          largeTransferMinor: majorToMinor(largeTransferMajor),
          requireMakerChecker
        },
        creditPolicies: {
          defaultCreditLimitMinor: majorToMinor(defaultCreditMajor)
        }
      }),
    onSuccess: () => toast({ type: 'success', title: 'System settings saved' }),
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const saveSheetConfigMutation = useMutation({
    mutationFn: () =>
      crmApi.updateGoogleSheetsConfig({
        enabled: sheetEnabled,
        spreadsheetId,
        webhookUrl,
        tabName
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['google-sheets-status'] });
      toast({ type: 'success', title: 'Google Sheets configuration saved' });
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const testSheetMutation = useMutation({
    mutationFn: crmApi.testGoogleSheetsConnection,
    onSuccess: (res) => {
      toast({
        type: 'success',
        title: 'Google Sheets connected',
        message: `Verified "${res.spreadsheetTitle}" (${res.tabName})`
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Connection failed', message: extractErrorMessage(err) })
  });

  const syncAllSheetMutation = useMutation({
    mutationFn: crmApi.syncAllGoogleSheets,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['google-sheets-status'] });
      toast({
        type: 'success',
        title: 'Transactions synced to Google Sheets',
        message: `${res.syncedCount} transaction(s) synced to "${res.tabName}"`
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Sync failed', message: extractErrorMessage(err) })
  });

  const syncClientsSheetMutation = useMutation({
    mutationFn: crmApi.syncClientsGoogleSheets,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['google-sheets-status'] });
      toast({
        type: 'success',
        title: 'Clients synced to Google Sheets',
        message: `${res.syncedCount} client(s) synced to "${res.tabName}" tab`
      });
    },
    onError: (err) => toast({ type: 'error', title: 'Client sync failed', message: extractErrorMessage(err) })
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings & Policies"
        description="Configure company profile, maker-checker rules, approval thresholds, and credit policies."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="grid gap-6 md:grid-cols-2"
      >
        <Card>
          <CardHeader><CardTitle>Company Profile</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Legal Company Name</Label>
              <Input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Finance Contact Email</Label>
              <Input type="email" required value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Default Client Credit Limit (INR)</Label>
              <Input type="number" step="0.01" value={defaultCreditMajor} onChange={(e) => setDefaultCreditMajor(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Approval Thresholds & Maker-Checker</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>High-Value Booking Threshold (Admin Only, INR)</Label>
              <Input type="number" step="0.01" value={highBookingMajor} onChange={(e) => setHighBookingMajor(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>High-Value Expense Threshold (Admin Only, INR)</Label>
              <Input type="number" step="0.01" value={highExpenseMajor} onChange={(e) => setHighExpenseMajor(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Large Transfer Threshold (INR)</Label>
              <Input type="number" step="0.01" value={largeTransferMajor} onChange={(e) => setLargeTransferMajor(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 pt-2 text-sm">
              <input
                type="checkbox"
                checked={requireMakerChecker}
                onChange={(e) => setRequireMakerChecker(e.target.checked)}
              />
              <span>Enforce strict Maker-Checker self-approval prevention</span>
            </label>
          </CardContent>
        </Card>

        <div className="md:col-span-2">
          <Button type="submit" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Saving...' : 'Save Configuration'}
          </Button>
        </div>
      </form>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <CardTitle>Google Sheets Live Transaction Sync</CardTitle>
          </div>
          {gsStatus?.isConfigured ? (
            <Badge variant="success">
              <CheckCircle2 className="mr-1 h-3 w-3" /> Connected &amp; Active
            </Badge>
          ) : (
            <Badge variant="warning">
              <AlertCircle className="mr-1 h-3 w-3" /> Setup Required
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Every posted ledger transaction (with date, client ID, client name, company account, and amount) is automatically recorded in a single Google Spreadsheet tab.
          </p>

          <div className="space-y-1.5">
            <Label>Apps Script Web App URL (Recommended — no Google Cloud key needed)</Label>
            <Input
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/...../exec"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Google Spreadsheet ID</Label>
              <Input
                value={spreadsheetId}
                onChange={(e) => setSpreadsheetId(e.target.value)}
                placeholder="e.g. 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Sheet Tab Name</Label>
              <Input
                value={tabName}
                onChange={(e) => setTabName(e.target.value)}
                placeholder="All Transactions"
              />
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
            <div>
              <span className="font-semibold">Service Account Email (share your sheet as Editor with this email): </span>
              <span className="font-mono">
                {gsStatus?.serviceAccountEmail || 'Not set in server .env (GOOGLE_SERVICE_ACCOUNT_EMAIL)'}
              </span>
            </div>
            <div>
              <span className="font-semibold">Private Key (.env): </span>
              <span>{gsStatus?.hasPrivateKey ? 'Configured' : 'Not set (GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)'}</span>
            </div>
            <div>
              <span className="font-semibold">Sync Progress: </span>
              <span>
                {gsStatus?.syncedTransactions ?? 0} / {gsStatus?.totalTransactions ?? 0} transactions synced
                {gsStatus?.lastSyncedAt ? ` · Last synced ${formatDateTime(gsStatus.lastSyncedAt)}` : ''}
              </span>
            </div>
            {gsStatus?.lastSyncError && (
              <div className="text-red-600 font-medium">
                Last sync error: {gsStatus.lastSyncError}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={sheetEnabled}
              onChange={(e) => setSheetEnabled(e.target.checked)}
            />
            <span>Automatically sync every new transaction to Google Sheets</span>
          </label>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={saveSheetConfigMutation.isPending}
              onClick={() => saveSheetConfigMutation.mutate()}
            >
              {saveSheetConfigMutation.isPending ? 'Saving...' : 'Save Sheet Settings'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={testSheetMutation.isPending}
              onClick={() => testSheetMutation.mutate()}
            >
              {testSheetMutation.isPending ? 'Testing...' : 'Test Connection'}
            </Button>
            <Button
              type="button"
              disabled={syncAllSheetMutation.isPending}
              onClick={() => syncAllSheetMutation.mutate()}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${syncAllSheetMutation.isPending ? 'animate-spin' : ''}`} />
              {syncAllSheetMutation.isPending ? 'Syncing...' : 'Sync All Transactions Now'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={syncClientsSheetMutation.isPending}
              onClick={() => syncClientsSheetMutation.mutate()}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${syncClientsSheetMutation.isPending ? 'animate-spin' : ''}`} />
              {syncClientsSheetMutation.isPending ? 'Syncing Clients...' : 'Sync Clients Now'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
