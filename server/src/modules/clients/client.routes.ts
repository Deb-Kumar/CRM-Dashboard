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
import { clientService } from './client.service.js';

const router = Router();
router.use(authenticate);

const createClientSchema = z.object({
  clientName: z.string().trim().min(2).max(120),
  companyName: z.string().trim().max(150).optional(),
  email: z.string().email(),
  phone: z.string().trim().min(6).max(30),
  address: z.string().trim().max(300).optional(),
  assignedCreditLimitMinor: z.number().int().min(0).default(0),
  minBalanceMinor: z.number().int().min(0).default(0),
  allowCreditBooking: z.boolean().default(true),
  loginPassword: z.string().min(8).optional()
});

const updateClientSchema = z.object({
  clientName: z.string().trim().min(2).max(120).optional(),
  companyName: z.string().trim().max(150).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  address: z.string().trim().max(300).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE']).optional(),
  minBalanceMinor: z.number().int().min(0).optional(),
  allowCreditBooking: z.boolean().optional()
});

const creditLimitSchema = z.object({
  assignedCreditLimitMinor: z.number().int().min(0),
  reason: z.string().trim().min(3).max(300)
});

const autoApproveSchema = z.object({
  autoApproveSpend: z.boolean(),
  reason: z.string().trim().max(300).optional()
});

const repaymentSchema = z.object({
  companyAccountId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  paymentReference: z.string().trim().min(2).max(120),
  notes: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().optional()
});

router.get(
  '/',
  requirePermission(PERMISSIONS.CLIENTS_READ),
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const result = await clientService.listClients({
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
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
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(createClientSchema),
  asyncHandler(async (req, res) => {
    const result = await clientService.createClient(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: result });
  })
);

router.get(
  '/me',
  requireRole(ROLES.CLIENT),
  asyncHandler(async (req, res) => {
    const clientId = resolveClientScope(req);
    const result = await clientService.getClientDetails(clientId);
    res.json({ success: true, data: result });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.CLIENTS_READ),
  asyncHandler(async (req, res) => {
    const result = await clientService.getClientDetails(String(req.params.id));
    res.json({ success: true, data: result });
  })
);

router.patch(
  '/:id',
  requireRole(ROLES.ADMIN),
  validateBody(updateClientSchema),
  asyncHandler(async (req, res) => {
    const result = await clientService.updateClient(String(req.params.id), req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.json({ success: true, data: result });
  })
);

router.patch(
  '/:id/credit-limit',
  requireRole(ROLES.ADMIN),
  validateBody(creditLimitSchema),
  asyncHandler(async (req, res) => {
    const result = await clientService.updateCreditLimit(
      String(req.params.id),
      req.body.assignedCreditLimitMinor,
      req.body.reason,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: result });
  })
);

router.patch(
  '/:id/auto-approve',
  requirePermission(PERMISSIONS.CLIENTS_AUTO_APPROVE_CONFIG),
  validateBody(autoApproveSchema),
  asyncHandler(async (req, res) => {
    const result = await clientService.updateAutoApproveSpend(
      String(req.params.id),
      req.body.autoApproveSpend,
      req.body.reason,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: result });
  })
);

router.post(
  '/:id/repayment',
  requirePermission(PERMISSIONS.CLIENTS_REPAYMENT),
  validateBody(repaymentSchema),
  asyncHandler(async (req, res) => {
    const txn = await clientService.recordRepayment(
      { clientId: String(req.params.id), ...req.body },
      { id: req.user!.id, role: req.user!.role }
    );
    res.status(201).json({ success: true, data: txn });
  })
);

router.get(
  '/:id/statement',
  asyncHandler(async (req, res, next) => {
    if (req.user!.role === ROLES.CLIENT) {
      const clientId = resolveClientScope(req, String(req.params.id));
      const pag = parsePagination(req.query as Record<string, unknown>);
      const result = await clientService.getClientStatement(clientId, {
        startDate: req.query.startDate as string | undefined,
        endDate: req.query.endDate as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.entries,
        client: result.client,
        wallet: result.wallet,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
      return;
    }
    requirePermission(PERMISSIONS.CLIENTS_READ)(req, res, async (err) => {
      if (err) {
        next(err);
        return;
      }
      const pag = parsePagination(req.query as Record<string, unknown>);
      const result = await clientService.getClientStatement(String(req.params.id), {
        startDate: req.query.startDate as string | undefined,
        endDate: req.query.endDate as string | undefined,
        ...pag
      });
      res.json({
        success: true,
        data: result.entries,
        client: result.client,
        wallet: result.wallet,
        meta: buildPaginationMeta(result.total, pag.page, pag.limit)
      });
    });
  })
);

export default router;
