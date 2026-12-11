import { google, type sheets_v4 } from 'googleapis';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { LedgerEntryModel } from '../ledger/ledgerEntry.model.js';
import { LedgerTransactionModel, type ILedgerTransaction } from '../ledger/ledgerTransaction.model.js';
import { ClientModel } from '../clients/client.model.js';
import { COA_CODES } from '../chart-of-accounts/chartOfAccount.model.js';
import { walletService } from '../wallets/wallet.service.js';
import { SystemSettingModel } from '../settings/systemSetting.model.js';

const HEADER_ROW = [
  'Date & Time (IST)',
  'Date (YYYY-MM-DD)',
  'Transaction #',
  'Type',
  'Client ID',
  'Client Name',
  'Company Account',
  'Credit (INR)',
  'Debit (INR)',
  'Closing Balance (INR)',
  'Description / Remarks',
  'Reference',
  'Status'
];

const CLIENT_HEADER_ROW = [
  'Client ID',
  'Client Name',
  'Company Name',
  'Email',
  'Phone',
  'Status',
  'Auto-Approve',
  'Prepaid Balance (INR)',
  'Credit Limit (INR)',
  'Outstanding Receivable (INR)',
  'Available Spending Power (INR)',
  'Created Date (IST)'
];

function formatIstDateTime(date: Date): { dateTime: string; dateOnly: string } {
  const d = new Date(date);
  const dateTime = d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
  const dateOnly = d.toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata'
  });
  return { dateTime, dateOnly };
}

function formatInrDecimal(minor: number): string {
  return (Number(minor || 0) / 100).toFixed(2);
}

function escapeSheetName(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

export const googleSheetsService = {
  async getConfig() {
    const setting = await SystemSettingModel.findOne({ key: 'GLOBAL' }).lean();
    const spreadsheetId = (
      setting?.googleSheets?.spreadsheetId ||
      env.GOOGLE_SHEETS_SPREADSHEET_ID ||
      ''
    ).trim();
    const webhookUrl = (
      setting?.googleSheets?.webhookUrl ||
      env.GOOGLE_SHEETS_WEBHOOK_URL ||
      ''
    ).trim();
    const tabName = (
      setting?.googleSheets?.tabName ||
      env.GOOGLE_SHEETS_TAB_NAME ||
      'All Transactions'
    ).trim();
    const enabled = setting?.googleSheets?.enabled ?? true;
    const serviceAccountEmail = env.GOOGLE_SERVICE_ACCOUNT_EMAIL.trim();
    const privateKey = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, '\n').trim();

    const hasServiceAccount = Boolean(spreadsheetId && serviceAccountEmail && privateKey);
    const hasWebhook = Boolean(webhookUrl);
    const isConfigured = Boolean(enabled && (hasWebhook || hasServiceAccount));

    return {
      enabled,
      spreadsheetId,
      webhookUrl,
      tabName,
      serviceAccountEmail,
      hasPrivateKey: Boolean(privateKey),
      privateKey,
      hasServiceAccount,
      hasWebhook,
      isConfigured,
      lastSyncedAt: setting?.googleSheets?.lastSyncedAt ?? null,
      lastSyncError: setting?.googleSheets?.lastSyncError ?? null
    };
  },

  async postToWebhook(webhookUrl: string, payload: Record<string, unknown>) {
    if (webhookUrl.endsWith('/dev')) {
      throw new AppError(
        'You pasted the /dev test URL. In Apps Script, click Deploy → New deployment → Web app and copy the /exec URL instead.',
        400,
        'GSHEETS_DEV_URL_NOT_ALLOWED'
      );
    }
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow'
    });
    const text = await res.text();
    let data: { ok?: boolean; error?: string; spreadsheetTitle?: string } = {};
    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) {
        throw new AppError(`Apps Script returned HTTP ${res.status}`, 502, 'GSHEETS_WEBHOOK_ERROR');
      }
      throw new AppError(
        'Apps Script URL did not return JSON. Make sure "Who has access" is set to "Anyone".',
        502,
        'GSHEETS_WEBHOOK_INVALID'
      );
    }
    if (!res.ok || data.ok === false) {
      throw new AppError(data.error || 'Apps Script webhook failed', 502, 'GSHEETS_WEBHOOK_ERROR');
    }
    return data;
  },

  createClient(serviceAccountEmail: string, privateKey: string): sheets_v4.Sheets {
    const auth = new google.auth.JWT({
      email: serviceAccountEmail,
      key: privateKey,
      scopes: ['https://www.googleapis.com/auth/spreadsheets']
    });
    return google.sheets({ version: 'v4', auth });
  },

  async ensureTabAndHeader(
    sheets: sheets_v4.Sheets,
    spreadsheetId: string,
    tabName: string
  ): Promise<string> {
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'properties.title,sheets.properties.title'
    });

    const existingTabs = (meta.data.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t));

    if (!existingTabs.includes(tabName)) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: tabName,
                  gridProperties: { frozenRowCount: 1 }
                }
              }
            }
          ]
        }
      });
    }

    const escaped = escapeSheetName(tabName);
    const headerCheck = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `${escaped}!A1:M1`
    });

    if (!headerCheck.data.values || headerCheck.data.values.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${escaped}!A1:M1`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [HEADER_ROW]
        }
      });
    }

    return meta.data.properties?.title || 'Google Spreadsheet';
  },

  async buildRow(
    txn: Pick<ILedgerTransaction, '_id' | 'transactionNumber' | 'transactionDate' | 'transactionType' | 'totalDebitMinor' | 'totalCreditMinor' | 'description' | 'referenceType' | 'referenceId' | 'status'>,
    runningBalanceByClient?: Map<string, number>
  ) {
    const entries = await LedgerEntryModel.find({ transactionId: txn._id })
      .populate('clientId', 'clientCode clientName')
      .populate('companyAccountId', 'accountCode accountName')
      .lean();

    const clientMap = new Map<string, string>();
    const clientIdObjectIds = new Set<string>();
    const accountSet = new Set<string>();
    let clientCreditMinor = 0;
    let clientDebitMinor = 0;

    for (const entry of entries) {
      const client = entry.clientId as unknown as {
        _id?: { toString(): string };
        clientCode?: string;
        clientName?: string;
      } | null;
      if (client?.clientCode) {
        clientMap.set(client.clientCode, client.clientName || client.clientCode);
        if (client._id) clientIdObjectIds.add(client._id.toString());
      }
      if (
        entry.coaCode === COA_CODES.CLIENT_PREPAID_LIABILITY ||
        entry.coaCode === COA_CODES.CLIENT_RECEIVABLES
      ) {
        clientCreditMinor += entry.creditMinor || 0;
        clientDebitMinor += entry.debitMinor || 0;
      }
      const acc = entry.companyAccountId as unknown as {
        accountCode?: string;
        accountName?: string;
      } | null;
      if (acc?.accountCode) {
        accountSet.add(acc.accountName ? `${acc.accountCode} - ${acc.accountName}` : acc.accountCode);
      }
    }

    const clientIds = clientMap.size > 0 ? Array.from(clientMap.keys()).join(', ') : '-';
    const clientNames =
      clientMap.size > 0 ? Array.from(clientMap.values()).join(', ') : 'Company / Internal';
    const companyAccounts = accountSet.size > 0 ? Array.from(accountSet).join(', ') : '-';
    const { dateTime, dateOnly } = formatIstDateTime(txn.transactionDate);

    let closingBalanceDisplay = '-';
    if (runningBalanceByClient && clientIdObjectIds.size > 0) {
      let combinedClosing = 0;
      for (const cid of clientIdObjectIds) {
        const nextBal = (runningBalanceByClient.get(cid) ?? 0) + clientCreditMinor - clientDebitMinor;
        runningBalanceByClient.set(cid, nextBal);
        combinedClosing += nextBal;
      }
      closingBalanceDisplay = formatInrDecimal(combinedClosing);
    }

    return [
      dateTime,
      dateOnly,
      txn.transactionNumber,
      txn.transactionType,
      clientIds,
      clientNames,
      companyAccounts,
      formatInrDecimal(clientCreditMinor),
      clientDebitMinor > 0 ? formatInrDecimal(-clientDebitMinor) : formatInrDecimal(0),
      closingBalanceDisplay,
      txn.description,
      `${txn.referenceType} (${txn.referenceId})`,
      txn.status
    ];
  },

  async syncTransactionLog(
    cfg: Awaited<ReturnType<typeof this.getConfig>>,
    txns?: Array<Pick<ILedgerTransaction, '_id' | 'transactionNumber' | 'transactionDate' | 'transactionType' | 'totalDebitMinor' | 'totalCreditMinor' | 'description' | 'referenceType' | 'referenceId' | 'status'>>
  ) {
    const list =
      txns ??
      (await LedgerTransactionModel.find({})
        .sort({ transactionDate: 1, createdAt: 1 })
        .lean());
    const runningBalanceByClient = new Map<string, number>();
    const rows: string[][] = [];
    for (const t of list) {
      rows.push(await this.buildRow(t, runningBalanceByClient));
    }
    const logTabName = 'Transaction Log';
    if (cfg.hasWebhook) {
      await this.postToWebhook(cfg.webhookUrl, {
        action: 'resync',
        tabName: logTabName,
        headers: HEADER_ROW,
        rows
      });
    } else {
      const sheets = this.createClient(cfg.serviceAccountEmail, cfg.privateKey);
      await this.ensureTabAndHeader(sheets, cfg.spreadsheetId, logTabName);
      const escaped = escapeSheetName(logTabName);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: cfg.spreadsheetId,
        range: `${escaped}!A2:M`
      });
      if (rows.length > 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: cfg.spreadsheetId,
          range: `${escaped}!A2`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: rows }
        });
      }
    }
  },

  async buildMatrixPayload() {
    const clients = await ClientModel.find({}).sort({ clientCode: 1 }).lean();
    const entries = await LedgerEntryModel.find({
      clientId: { $ne: null },
      coaCode: { $in: [COA_CODES.CLIENT_PREPAID_LIABILITY, COA_CODES.CLIENT_RECEIVABLES] }
    })
      .sort({ transactionDate: 1, createdAt: 1 })
      .lean();

    const dateLabelMap = new Map<string, string>();
    const cellTotals = new Map<string, { creditMinor: number; debitMinor: number }>();

    for (const e of entries) {
      const d = new Date(e.transactionDate);
      const dateKey = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      if (!dateLabelMap.has(dateKey)) {
        dateLabelMap.set(
          dateKey,
          d.toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            year: 'numeric'
          })
        );
      }
      const key = `${e.clientId!.toString()}|${dateKey}`;
      const cur = cellTotals.get(key) ?? { creditMinor: 0, debitMinor: 0 };
      cur.creditMinor += e.creditMinor || 0;
      cur.debitMinor += e.debitMinor || 0;
      cellTotals.set(key, cur);
    }

    let sortedDateKeys = Array.from(dateLabelMap.keys()).sort();
    if (sortedDateKeys.length === 0) {
      const now = new Date();
      const todayKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      dateLabelMap.set(
        todayKey,
        now.toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          year: 'numeric'
        })
      );
      sortedDateKeys = [todayKey];
    }

    const headerRow1: string[] = ['Client Id', 'Client Name'];
    const headerRow2: string[] = ['', ''];
    for (const dk of sortedDateKeys) {
      headerRow1.push(dateLabelMap.get(dk)!, '');
      headerRow2.push('Credit', 'Debit');
    }
    headerRow1.push('Closing Balance');
    headerRow2.push('');

    const rows: string[][] = [];
    for (const c of clients) {
      const wallet = await walletService.getWalletSummary(c._id.toString());
      const closingMinor = wallet.prepaidBalanceMinor - wallet.outstandingReceivableMinor;
      const row: string[] = [c.clientCode, c.clientName];
      for (const dk of sortedDateKeys) {
        const totals = cellTotals.get(`${c._id.toString()}|${dk}`) ?? {
          creditMinor: 0,
          debitMinor: 0
        };
        row.push(formatInrDecimal(totals.creditMinor), formatInrDecimal(totals.debitMinor));
      }
      row.push(formatInrDecimal(closingMinor));
      rows.push(row);
    }

    return {
      headerRow1,
      headerRow2,
      dateCount: sortedDateKeys.length,
      rows
    };
  },

  async syncTransactionById(transactionId: string): Promise<void> {
    if (env.NODE_ENV === 'test') return;

    const cfg = await this.getConfig();
    if (!cfg.isConfigured) return;

    try {
      const txn = await LedgerTransactionModel.findById(transactionId).lean();
      if (!txn || txn.sheetSyncedAt) return;

      const matrix = await this.buildMatrixPayload();
      if (cfg.hasWebhook) {
        await this.postToWebhook(cfg.webhookUrl, {
          action: 'matrix',
          tabName: cfg.tabName,
          ...matrix
        });
      } else {
        const sheets = this.createClient(cfg.serviceAccountEmail, cfg.privateKey);
        await this.ensureTabAndHeader(sheets, cfg.spreadsheetId, cfg.tabName);
        const escaped = escapeSheetName(cfg.tabName);
        await sheets.spreadsheets.values.clear({
          spreadsheetId: cfg.spreadsheetId,
          range: `${escaped}!A1:ZZ`
        });
        await sheets.spreadsheets.values.update({
          spreadsheetId: cfg.spreadsheetId,
          range: `${escaped}!A1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: {
            values: [matrix.headerRow1, matrix.headerRow2, ...matrix.rows]
          }
        });
      }

      const now = new Date();
      await this.syncTransactionLog(cfg);
      await LedgerTransactionModel.updateOne(
        { _id: txn._id },
        { $set: { sheetSyncedAt: now } }
      );
      await SystemSettingModel.updateOne(
        { key: 'GLOBAL' },
        {
          $set: {
            'googleSheets.lastSyncedAt': now,
            'googleSheets.lastSyncError': null
          }
        }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sheets sync failed';
      console.error('[GoogleSheetsSyncError]', msg);
      await SystemSettingModel.updateOne(
        { key: 'GLOBAL' },
        { $set: { 'googleSheets.lastSyncError': msg } }
      ).catch(() => {});
    }
  },

  async testConnection() {
    const cfg = await this.getConfig();
    if (cfg.hasWebhook) {
      const res = await this.postToWebhook(cfg.webhookUrl, {
        action: 'test',
        tabName: cfg.tabName,
        headers: HEADER_ROW
      });
      return {
        spreadsheetTitle: res.spreadsheetTitle || 'Google Spreadsheet (Webhook)',
        spreadsheetId: cfg.spreadsheetId,
        tabName: cfg.tabName
      };
    }

    if (!cfg.spreadsheetId) {
      throw new AppError('Google Spreadsheet ID is not configured', 400, 'GSHEETS_NOT_CONFIGURED');
    }
    if (!cfg.serviceAccountEmail || !cfg.privateKey) {
      throw new AppError(
        'Configure an Apps Script Web App URL (recommended) or Service Account credentials in server .env',
        400,
        'GSHEETS_CREDENTIALS_MISSING'
      );
    }

    const sheets = this.createClient(cfg.serviceAccountEmail, cfg.privateKey);
    const spreadsheetTitle = await this.ensureTabAndHeader(
      sheets,
      cfg.spreadsheetId,
      cfg.tabName
    );

    return {
      spreadsheetTitle,
      spreadsheetId: cfg.spreadsheetId,
      tabName: cfg.tabName
    };
  },

  async resyncAllTransactions() {
    const cfg = await this.getConfig();
    if (!cfg.isConfigured) {
      throw new AppError(
        'Google Sheets integration is not configured (set Apps Script Web App URL or Service Account credentials)',
        400,
        'GSHEETS_NOT_CONFIGURED'
      );
    }

    const txns = await LedgerTransactionModel.find({})
      .sort({ transactionDate: 1, createdAt: 1 })
      .lean();

    const matrix = await this.buildMatrixPayload();

    if (cfg.hasWebhook) {
      await this.postToWebhook(cfg.webhookUrl, {
        action: 'matrix',
        tabName: cfg.tabName,
        ...matrix
      });
    } else {
      const sheets = this.createClient(cfg.serviceAccountEmail, cfg.privateKey);
      await this.ensureTabAndHeader(sheets, cfg.spreadsheetId, cfg.tabName);

      const escaped = escapeSheetName(cfg.tabName);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: cfg.spreadsheetId,
        range: `${escaped}!A1:ZZ`
      });

      await sheets.spreadsheets.values.update({
        spreadsheetId: cfg.spreadsheetId,
        range: `${escaped}!A1`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [matrix.headerRow1, matrix.headerRow2, ...matrix.rows]
        }
      });
    }

    await this.syncTransactionLog(cfg, txns);

    const now = new Date();
    if (txns.length > 0) {
      await LedgerTransactionModel.updateMany(
        { _id: { $in: txns.map((t) => t._id) } },
        { $set: { sheetSyncedAt: now } }
      );
    }
    await SystemSettingModel.updateOne(
      { key: 'GLOBAL' },
      {
        $set: {
          'googleSheets.lastSyncedAt': now,
          'googleSheets.lastSyncError': null
        }
      }
    );

    return {
      syncedCount: matrix.rows.length,
      spreadsheetId: cfg.spreadsheetId,
      tabName: cfg.tabName,
      syncedAt: now
    };
  },

  async syncClients() {
    const cfg = await this.getConfig();
    if (!cfg.isConfigured) {
      throw new AppError(
        'Google Sheets integration is not configured (set Apps Script Web App URL or Service Account credentials)',
        400,
        'GSHEETS_NOT_CONFIGURED'
      );
    }

    const clients = await ClientModel.find({}).sort({ clientCode: 1 }).lean();
    const rows: string[][] = [];

    for (const c of clients) {
      const wallet = await walletService.getWalletSummary(c._id.toString());
      const { dateTime } = formatIstDateTime(c.createdAt);
      rows.push([
        c.clientCode,
        c.clientName,
        c.companyName || '-',
        c.email,
        c.phone || '-',
        c.status,
        c.autoApproveSpend ? 'ON' : 'OFF',
        formatInrDecimal(wallet.prepaidBalanceMinor),
        formatInrDecimal(wallet.assignedCreditLimitMinor),
        formatInrDecimal(wallet.outstandingReceivableMinor),
        formatInrDecimal(wallet.totalAvailableSpendingPowerMinor),
        dateTime
      ]);
    }

    const clientsTabName = 'Clients';
    if (cfg.hasWebhook) {
      await this.postToWebhook(cfg.webhookUrl, {
        action: 'resync',
        tabName: clientsTabName,
        headers: CLIENT_HEADER_ROW,
        rows
      });
    } else {
      const sheets = this.createClient(cfg.serviceAccountEmail, cfg.privateKey);
      await this.ensureTabAndHeader(sheets, cfg.spreadsheetId, clientsTabName);
      const escaped = escapeSheetName(clientsTabName);
      await sheets.spreadsheets.values.clear({
        spreadsheetId: cfg.spreadsheetId,
        range: `${escaped}!A2:L`
      });
      if (rows.length > 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId: cfg.spreadsheetId,
          range: `${escaped}!A2`,
          valueInputOption: 'USER_ENTERED',
          requestBody: { values: rows }
        });
      }
    }

    const now = new Date();
    await SystemSettingModel.updateOne(
      { key: 'GLOBAL' },
      {
        $set: {
          'googleSheets.lastSyncedAt': now,
          'googleSheets.lastSyncError': null
        }
      }
    );

    return {
      syncedCount: rows.length,
      tabName: clientsTabName,
      syncedAt: now
    };
  },

  async getStatus() {
    const cfg = await this.getConfig();
    const [totalTransactions, syncedTransactions] = await Promise.all([
      LedgerTransactionModel.countDocuments({}),
      LedgerTransactionModel.countDocuments({ sheetSyncedAt: { $ne: null } })
    ]);

    return {
      enabled: cfg.enabled,
      isConfigured: cfg.isConfigured,
      spreadsheetId: cfg.spreadsheetId,
      webhookUrl: cfg.webhookUrl,
      tabName: cfg.tabName,
      serviceAccountEmail: cfg.serviceAccountEmail,
      hasPrivateKey: cfg.hasPrivateKey,
      lastSyncedAt: cfg.lastSyncedAt,
      lastSyncError: cfg.lastSyncError,
      totalTransactions,
      syncedTransactions,
      pendingTransactions: Math.max(0, totalTransactions - syncedTransactions)
    };
  }
};
