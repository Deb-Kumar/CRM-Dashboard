import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { PERMISSIONS } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { reconciliationService } from './reconciliation.service.js';

const router = Router();
router.use(authenticate, requirePermission(PERMISSIONS.RECONCILIATION_MANAGE));

const runReconciliationSchema = z.object({
  companyAccountId: z.string().min(1),
  periodStart: z.string().min(4),
  periodEnd: z.string().min(4),
  statementOpeningMinor: z.number().int(),
  statementClosingMinor: z.number().int(),
  statementLines: z.array(
    z.object({
      statementDate: z.string().min(4),
      statementRef: z.string().optional(),
      description: z.string().min(1),
      statementAmountMinor: z.number().int().positive(),
      direction: z.enum(['CREDIT', 'DEBIT'])
    })
  )
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const result = await reconciliationService.listReconciliations({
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
  validateBody(runReconciliationSchema),
  asyncHandler(async (req, res) => {
    const rec = await reconciliationService.runReconciliation(req.body, {
      id: req.user!.id,
      role: req.user!.role
    });
    res.status(201).json({ success: true, data: rec });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const rec = await reconciliationService.getById(String(req.params.id));
    res.json({ success: true, data: rec });
  })
);

export default router;
