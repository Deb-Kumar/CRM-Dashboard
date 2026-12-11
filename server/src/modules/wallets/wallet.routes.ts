import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import {
  requirePermission,
  requireRole,
  resolveClientScope
} from '../../middleware/rbac.middleware.js';
import { PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { walletService } from './wallet.service.js';

const router = Router();
router.use(authenticate);

router.get(
  '/me',
  requireRole(ROLES.CLIENT),
  asyncHandler(async (req, res) => {
    const clientId = resolveClientScope(req);
    const summary = await walletService.getWalletSummary(clientId);
    res.json({ success: true, data: summary });
  })
);

router.get(
  '/:clientId',
  requirePermission(PERMISSIONS.CLIENTS_READ),
  asyncHandler(async (req, res) => {
    const summary = await walletService.getWalletSummary(String(req.params.clientId));
    res.json({ success: true, data: summary });
  })
);

router.get(
  '/:clientId/verify',
  requireRole(ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const check = await walletService.verifyLedgerConsistency(String(req.params.clientId));
    res.json({ success: true, data: check });
  })
);

export default router;
