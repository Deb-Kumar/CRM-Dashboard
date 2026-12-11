import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import {
  requirePermission,
  requireRole,
  resolveClientScope
} from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { ledgerService } from './ledger.service.js';

const router = Router();
router.use(authenticate);

const reverseSchema = z.object({
  reason: z.string().trim().min(3).max(300)
});

router.get(
  '/transactions',
  asyncHandler(async (req, res, next) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req);
      const result = await ledgerService.listTransactions({
        clientId,
        transactionType: req.query.transactionType as string | undefined,
        status: req.query.status as string | undefined,
        referenceId: req.query.referenceId as string | undefined,
        startDate: req.query.startDate as string | undefined,
        endDate: req.query.endDate as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.items,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
      return;
    }

    requirePermission(PERMISSIONS.TRANSACTIONS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const result = await ledgerService.listTransactions({
        clientId: req.query.clientId as string | undefined,
        companyAccountId: req.query.companyAccountId as string | undefined,
        transactionType: req.query.transactionType as string | undefined,
        status: req.query.status as string | undefined,
        referenceId: req.query.referenceId as string | undefined,
        startDate: req.query.startDate as string | undefined,
        endDate: req.query.endDate as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.items,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
    });
  })
);

router.get(
  '/transactions/:id',
  asyncHandler(async (req, res, next) => {
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req);
      const tx = await ledgerService.getTransactionById(String(req.params.id), clientId);
      res.json({ success: true, data: tx });
      return;
    }
    requirePermission(PERMISSIONS.TRANSACTIONS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const tx = await ledgerService.getTransactionById(String(req.params.id));
      res.json({ success: true, data: tx });
    });
  })
);

router.post(
  '/transactions/:id/reverse',
  requireRole(ROLES.ADMIN),
  validateBody(reverseSchema),
  asyncHandler(async (req, res) => {
    const reversal = await ledgerService.reverseTransaction(
      String(req.params.id),
      req.body.reason,
      req.user!.id,
      req.user!.role
    );
    res.status(201).json({ success: true, data: reversal });
  })
);

export default router;
