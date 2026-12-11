import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import {
  requirePermission,
  requireRole,
  resolveClientScope
} from '../../middleware/rbac.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { AppError } from '../../utils/AppError.js';
import { reportService } from './report.service.js';
import { exportService } from './export.service.js';

const router = Router();
router.use(authenticate);

router.get(
  '/dashboard/admin',
  requireRole(ROLES.ADMIN),
  asyncHandler(async (_req, res) => {
    const data = await reportService.getAdminDashboard();
    res.json({ success: true, data });
  })
);

router.get(
  '/dashboard/accounts',
  requireRole(ROLES.ADMIN, ROLES.ACCOUNTS),
  asyncHandler(async (_req, res) => {
    const data = await reportService.getAccountsDashboard();
    res.json({ success: true, data });
  })
);

router.get(
  '/dashboard/client',
  requireRole(ROLES.CLIENT),
  asyncHandler(async (req, res) => {
    const clientId = resolveClientScope(req);
    const data = await reportService.getClientDashboard(clientId);
    res.json({ success: true, data });
  })
);

router.get(
  '/profit-and-loss',
  requirePermission(PERMISSIONS.REPORTS_EXPORT),
  asyncHandler(async (req, res, next) => {
    if (req.query.format) {
      next();
      return;
    }
    const data = await reportService.getProfitAndLoss(
      req.query.startDate as string | undefined,
      req.query.endDate as string | undefined
    );
    res.json({ success: true, data });
  })
);

router.get(
  '/:reportType',
  asyncHandler(async (req, res, next) => {
    const reportType = String(req.params.reportType);
    const format = (req.query.format as string | undefined)?.toLowerCase();

    const runReport = async (clientIdOverride?: string) => {
      const report = await reportService.generateReportRows(reportType, {
        startDate: req.query.startDate as string | undefined,
        endDate: req.query.endDate as string | undefined,
        clientId: clientIdOverride ?? (req.query.clientId as string | undefined),
        companyAccountId: req.query.companyAccountId as string | undefined,
        transactionType: req.query.transactionType as string | undefined,
        status: req.query.status as string | undefined,
        referenceId: req.query.referenceId as string | undefined
      });

      if (format === 'csv') {
        const buf = exportService.toCsvBuffer(report.columns, report.rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${reportType}.csv"`);
        res.send(buf);
        return;
      }

      if (format === 'xlsx') {
        const buf = await exportService.toExcelBuffer(report.title, report.columns, report.rows);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="${reportType}.xlsx"`);
        res.send(buf);
        return;
      }

      if (format === 'pdf') {
        const buf = await exportService.toPdfBuffer(report.title, report.columns, report.rows);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${reportType}.pdf"`);
        res.send(buf);
        return;
      }

      res.json({ success: true, data: report });
    };

    if (req.user!.role === ROLES.CLIENT) {
      const allowedClientReports = new Set([
        'client-statement',
        'daily-transactions',
        'monthly-transactions',
        'bookings',
        'deposits'
      ]);
      if (!allowedClientReports.has(reportType)) {
        throw new AppError('Clients cannot access this report type', 403, 'FORBIDDEN');
      }
      const clientId = resolveClientScope(req);
      await runReport(clientId);
      return;
    }

    requirePermission(PERMISSIONS.REPORTS_EXPORT)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      await runReport();
    });
  })
);

export default router;
