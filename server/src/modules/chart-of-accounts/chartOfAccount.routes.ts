import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { PERMISSIONS } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { chartOfAccountService } from './chartOfAccount.service.js';

const router = Router();

router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.ACCOUNTS_READ),
  asyncHandler(async (_req, res) => {
    const accounts = await chartOfAccountService.listAll();
    res.json({ success: true, data: accounts });
  })
);

export default router;
