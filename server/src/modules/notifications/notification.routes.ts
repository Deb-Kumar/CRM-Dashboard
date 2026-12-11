import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { isStaffRole, ROLES } from '../../config/constants.js';
import { NotificationModel } from './notification.model.js';

const router = Router();
router.use(authenticate);

function buildNotificationScopeFilter(user: NonNullable<Express.Request['user']>) {
  if (user.role === ROLES.CLIENT && user.clientId) {
    return {
      $or: [{ recipientUserId: user.id }, { clientId: user.clientId, recipientRole: 'CLIENT' }]
    };
  }
  const roleOrs: Array<Record<string, unknown>> = [
    { recipientUserId: user.id },
    { recipientRole: user.role }
  ];
  if (isStaffRole(user.role) && user.role !== ROLES.ACCOUNTS) {
    roleOrs.push({ recipientRole: ROLES.ACCOUNTS });
  }
  return { $or: roleOrs };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const filter = buildNotificationScopeFilter(req.user!);

    const [items, total] = await Promise.all([
      NotificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(pag.skip)
        .limit(pag.limit)
        .lean(),
      NotificationModel.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: items,
      meta: buildPaginationMeta(total, pag.page, pag.limit)
    });
  })
);

router.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    const filter = { ...buildNotificationScopeFilter(req.user!), isRead: false };
    const count = await NotificationModel.countDocuments(filter);
    res.json({ success: true, data: { count } });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const filter = { _id: req.params.id, ...buildNotificationScopeFilter(req.user!) };
    const updated = await NotificationModel.findOneAndUpdate(
      filter,
      { isRead: true, readAt: new Date() },
      { new: true }
    );
    res.json({ success: true, data: updated });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const filter = { ...buildNotificationScopeFilter(req.user!), isRead: false };
    await NotificationModel.updateMany(filter, { isRead: true, readAt: new Date() });
    res.json({ success: true, data: { message: 'All notifications marked read' } });
  })
);

export default router;
