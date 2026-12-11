import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { bookingPaymentService } from './bookingPayment.service.js';

const router = Router();
router.use(authenticate);

const createPaymentSchema = z.object({
  bookingId: z.string().min(1),
  companyAccountId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  paymentMethod: z.string().trim().min(2).max(60),
  supplierReference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(300).optional(),
  executeImmediately: z.boolean().default(false)
});

const statusSchema = z.object({
  status: z.enum(['APPROVED', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED']),
  supplierReference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional()
});

router.get(
  '/',
  requirePermission(PERMISSIONS.PAYMENTS_MANAGE),
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const result = await bookingPaymentService.listPayments({
      bookingId: req.query.bookingId as string | undefined,
      clientId: req.query.clientId as string | undefined,
      companyAccountId: req.query.companyAccountId as string | undefined,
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
  requirePermission(PERMISSIONS.PAYMENTS_MANAGE),
  validateBody(createPaymentSchema),
  asyncHandler(async (req, res) => {
    const result = await bookingPaymentService.createPayment(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: result });
  })
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.PAYMENTS_MANAGE),
  validateBody(statusSchema),
  asyncHandler(async (req, res) => {
    const result = await bookingPaymentService.updateStatus(
      String(req.params.id),
      req.body.status,
      req.body,
      { id: req.user!.id, role: req.user!.role }
    );
    res.json({ success: true, data: result });
  })
);

export default router;
