import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { AuditLogModel } from './auditLog.model.js';

const router = Router();
router.use(authenticate, requireRole(ROLES.ADMIN));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const query: Record<string, unknown> = {};
    if (req.query.userId) query.userId = req.query.userId;
    if (req.query.module) query.module = req.query.module;
    if (req.query.action) query.action = { $regex: req.query.action, $options: 'i' };
    if (req.query.entityType) query.entityType = req.query.entityType;

    const [items, total] = await Promise.all([
      AuditLogModel.find(query)
        .sort({ createdAt: -1 })
        .skip(pag.skip)
        .limit(pag.limit)
        .populate('userId', 'name email role')
        .lean(),
      AuditLogModel.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: items,
      meta: buildPaginationMeta(total, pag.page, pag.limit)
    });
  })
);

export default router;
