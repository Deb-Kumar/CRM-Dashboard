import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import {
  requirePermission,
  resolveClientScope
} from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { AppError } from '../../utils/AppError.js';
import { CompanyAccountModel } from '../company-accounts/companyAccount.model.js';
import { depositService } from './deposit.service.js';

const router = Router();
router.use(authenticate);

const recordDepositSchema = z.object({
  clientId: z.string().min(1).optional(),
  companyAccountId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  paymentMethod: z.enum([
    'BANK_TRANSFER',
    'UPI',
    'NEFT',
    'RTGS',
    'IMPS',
    'CHEQUE',
    'CASH',
    'CARD',
    'OTHER'
  ]),
  paymentReference: z.string().trim().min(2).max(120),
  notes: z.string().trim().max(500).optional()
});

router.get(
  '/',
  asyncHandler(async (req, res, next) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req);
      const result = await depositService.listDeposits({
        clientId,
        status: req.query.status as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.items,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
      return;
    }

    requirePermission(PERMISSIONS.DEPOSITS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const result = await depositService.listDeposits({
        clientId: req.query.clientId as string | undefined,
        status: req.query.status as string | undefined,
        companyAccountId: req.query.companyAccountId as string | undefined,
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
  '/accounts',
  asyncHandler(async (_req, res) => {
    const accounts = await CompanyAccountModel.find({ status: 'ACTIVE' })
      .select('_id accountCode accountName accountType bankName')
      .sort({ accountCode: 1 })
      .lean();
    res.json({ success: true, data: accounts });
  })
);

router.post(
  '/',
  validateBody(recordDepositSchema),
  asyncHandler(async (req, res, next) => {
    if (req.user!.role === ROLES.CLIENT) {
      const ownClientId = resolveClientScope(req);
      if (req.body.clientId && req.body.clientId !== ownClientId) {
        throw new AppError('Clients can only deposit into their own wallet', 403, 'FORBIDDEN');
      }
      const result = await depositService.recordDeposit(
        { ...req.body, clientId: ownClientId },
        { id: req.user!.id, role: req.user!.role }
      );
      res.status(201).json({ success: true, data: result });
      return;
    }

    requirePermission(PERMISSIONS.DEPOSITS_VERIFY)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      if (!req.body.clientId) {
        next(new AppError('clientId is required', 400, 'VALIDATION_ERROR'));
        return;
      }
      const result = await depositService.recordDeposit(req.body, {
        id: req.user!.id,
        role: req.user!.role
      });
      res.status(201).json({ success: true, data: result });
    });
  })
);

export default router;
