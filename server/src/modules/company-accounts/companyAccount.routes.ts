import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requirePermission, requireRole } from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { companyAccountService } from './companyAccount.service.js';

const router = Router();
router.use(authenticate);

const createAccountSchema = z.object({
  accountName: z.string().trim().min(2).max(120),
  accountType: z.enum(['BANK', 'CASH', 'OTHER']),
  bankName: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().max(60).optional(),
  openingBalanceMinor: z.number().int().min(0).default(0),
  currency: z.string().trim().length(3).default('INR')
});

const updateAccountSchema = z.object({
  accountName: z.string().trim().min(2).max(120).optional(),
  accountType: z.enum(['BANK', 'CASH', 'OTHER']).optional(),
  bankName: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().max(60).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional()
});

const transferSchema = z.object({
  sourceAccountId: z.string().min(1),
  destinationAccountId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  description: z.string().trim().min(3).max(250),
  idempotencyKey: z.string().trim().optional()
});

const addBalanceSchema = z.object({
  amountMinor: z.number().int().positive(),
  description: z.string().trim().min(3).max(250),
  reference: z.string().trim().max(80).optional(),
  idempotencyKey: z.string().trim().optional()
});

router.get(
  '/',
  requirePermission(PERMISSIONS.ACCOUNTS_READ),
  asyncHandler(async (req, res) => {
    const reveal = req.user!.role === ROLES.ADMIN && req.query.reveal === 'true';
    const items = await companyAccountService.listAccounts(
      {
        accountType: req.query.accountType as string | undefined,
        status: req.query.status as string | undefined
      },
      reveal
    );
    res.json({ success: true, data: items });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.ACCOUNTS_CREATE),
  validateBody(createAccountSchema),
  asyncHandler(async (req, res) => {
    const account = await companyAccountService.createAccount(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: account });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.ACCOUNTS_READ),
  asyncHandler(async (req, res) => {
    const reveal = req.user!.role === ROLES.ADMIN && req.query.reveal === 'true';
    const account = await companyAccountService.getAccountById(String(req.params.id), reveal);
    res.json({ success: true, data: account });
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateAccountSchema),
  asyncHandler(async (req, res) => {
    const account = await companyAccountService.updateAccount(
      String(req.params.id),
      req.body,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: account });
  })
);

router.post(
  '/transfer',
  requirePermission(PERMISSIONS.ACCOUNTS_TRANSFER),
  validateBody(transferSchema),
  asyncHandler(async (req, res) => {
    const txn = await companyAccountService.transferFunds(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: txn });
  })
);

router.post(
  '/:id/add-balance',
  requirePermission(PERMISSIONS.ACCOUNTS_CREATE),
  validateBody(addBalanceSchema),
  asyncHandler(async (req, res) => {
    const result = await companyAccountService.addBalance(String(req.params.id), req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: result });
  })
);

router.get(
  '/:id/statement',
  requirePermission(PERMISSIONS.ACCOUNTS_READ),
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const result = await companyAccountService.getAccountStatement(String(req.params.id), {
      startDate: req.query.startDate as string | undefined,
      endDate: req.query.endDate as string | undefined,
      ...pag
    });
    res.json({
      success: true,
      data: result.entries,
      account: result.account,
      meta: buildPaginationMeta(result.total, pag.page, pag.limit)
    });
  })
);

export default router;
