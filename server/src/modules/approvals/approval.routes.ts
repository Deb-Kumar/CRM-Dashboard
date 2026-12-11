import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requirePermission, requireRole } from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { approvalService } from './approval.service.js';

const router = Router();
router.use(authenticate);

const adjustmentSchema = z.object({
  clientId: z.string().min(1),
  targetWallet: z.enum(['PREPAID', 'RECEIVABLE']),
  direction: z.enum(['CREDIT', 'DEBIT']),
  amountMinor: z.number().int().positive(),
  reason: z.string().trim().min(3).max(300)
});

const decideSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  decisionNote: z.string().trim().max(300).optional()
});

router.get(
  '/',
  requireRole(ROLES.ADMIN, ROLES.ACCOUNTS),
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const result = await approvalService.listApprovalRequests({
      status: req.query.status as string | undefined,
      requestType: req.query.requestType as string | undefined,
      ...pag
    });
    res.json({
      success: true,
      data: result.items,
      meta: buildPaginationMeta(result.total, pag.page, pag.limit)
    });
  })
);

router.post(
  '/balance-adjustment',
  requirePermission(PERMISSIONS.CLIENTS_ADJUSTMENT_REQUEST),
  validateBody(adjustmentSchema),
  asyncHandler(async (req, res) => {
    const doc = await approvalService.requestBalanceAdjustment(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: doc });
  })
);

router.post(
  '/direct-balance-adjustment',
  requireRole(ROLES.ADMIN),
  validateBody(adjustmentSchema),
  asyncHandler(async (req, res) => {
    const txn = await approvalService.executeDirectAdminAdjustment(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: txn });
  })
);

router.post(
  '/:id/decide',
  requireRole(ROLES.ADMIN),
  validateBody(decideSchema),
  asyncHandler(async (req, res) => {
    const result = await approvalService.decideApprovalRequest(
      String(req.params.id),
      req.body.decision,
      req.body.decisionNote,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: result });
  })
);

export default router;
