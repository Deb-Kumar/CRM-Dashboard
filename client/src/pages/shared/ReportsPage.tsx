import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { downloadReportFile } from '../../utils/download';
import { useToast } from '../../hooks/useToast';
import { extractErrorMessage } from '../../services/api';
import { formatINR } from '../../utils/format';
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from '../../components/ui/Primitives';
import { LoadingState, PageHeader } from '../../components/common/CommonComponents';

const REPORT_TYPES = [
  { value: 'daily-transactions', label: 'Daily Transactions' },
  { value: 'monthly-transactions', label: 'Monthly Transactions' },
  { value: 'account-statement', label: 'Company Account Statements' },
  { value: 'client-statement', label: 'Client Financial Statements' },
  { value: 'deposits', label: 'Deposits Report' },
  { value: 'bookings', label: 'Bookings Report' },
  { value: 'booking-profitability', label: 'Booking Profitability' },
  { value: 'outstanding-receivables', label: 'Outstanding Receivables' },
  { value: 'profit-and-loss', label: 'Profit & Loss Statement' }
];

export function ReportsPage() {
  const { toast } = useToast();
  const [reportType, setReportType] = useState('profit-and-loss');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);

  const { data: reportData, isLoading } = useQuery({
    queryKey: ['report', reportType, startDate, endDate],
    queryFn: () =>
      crmApi.getReport(reportType, {
        startDate: startDate || undefined,
        endDate: endDate || undefined
      })
  });

  const { data: pnlData } = useQuery({
    queryKey: ['pnl-summary', startDate, endDate],
    queryFn: () =>
      crmApi.getProfitAndLoss({
        startDate: startDate || undefined,
        endDate: endDate || undefined
      }),
    enabled: reportType === 'profit-and-loss'
  });

  const handleExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setExporting(format);
    try {
      await downloadReportFile(reportType, format, {
        startDate: startDate || undefined,
        endDate: endDate || undefined
      });
      toast({ type: 'success', title: `Exported ${format.toUpperCase()} report` });
    } catch (err) {
      toast({ type: 'error', title: 'Export failed', message: extractErrorMessage(err) });
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Reports & Exports"
        description="Ledger-verified reports with direct CSV, Excel (.xlsx), and PDF streaming exports."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" disabled={!!exporting} onClick={() => handleExport('csv')}>
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button variant="outline" size="sm" disabled={!!exporting} onClick={() => handleExport('xlsx')}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </Button>
            <Button variant="accent" size="sm" disabled={!!exporting} onClick={() => handleExport('pdf')}>
              <FileText className="h-3.5 w-3.5" />
              PDF
            </Button>
          </div>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Select className="w-64" value={reportType} onChange={(e) => setReportType(e.target.value)}>
            {REPORT_TYPES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </Select>
          <Input
            type="date"
            className="w-40"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <Input
            type="date"
            className="w-40"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </CardContent>
      </Card>

      {reportType === 'profit-and-loss' && pnlData && (
        <div className="grid gap-4 sm:grid-cols-4">
          <Card>
            <CardHeader><CardTitle className="text-xs text-muted-foreground">Net Revenue</CardTitle></CardHeader>
            <CardContent className="text-xl font-bold">{formatINR(pnlData.netRevenueMinor)}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-xs text-muted-foreground">Booking Cost</CardTitle></CardHeader>
            <CardContent className="text-xl font-bold">{formatINR(pnlData.bookingCostMinor)}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-xs text-muted-foreground">Gross Profit</CardTitle></CardHeader>
            <CardContent className="text-xl font-bold tabular-nums text-[#15803D]">{formatINR(pnlData.grossProfitMinor)}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-xs text-muted-foreground">Net Profit</CardTitle></CardHeader>
            <CardContent className="text-xl font-bold tabular-nums text-[#08732F]">{formatINR(pnlData.netProfitMinor)}</CardContent>
          </Card>
        </div>
      )}

      {isLoading ? (
        <LoadingState />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{reportData?.title || 'Report Preview'}</CardTitle>
          </CardHeader>
          <CardContent>
            {!reportData?.rows?.length ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No records match the selected filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                    <tr>
                      {reportData.columns.map((col: string) => (
                        <th key={col} className="px-3 py-2.5 whitespace-nowrap">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {reportData.rows.map((row: any, idx: number) => (
                      <tr key={idx} className="hover:bg-muted/30">
                        {reportData.columns.map((col: string) => (
                          <td key={col} className="px-3 py-2 whitespace-nowrap">{row[col]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
