import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../../config/constants.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { SystemSettingModel } from '../settings/systemSetting.model.js';
import { googleSheetsService } from './googleSheets.service.js';

const router = Router();
router.use(authenticate, requireRole(ROLES.ADMIN));

router.get(
  '/status',
  asyncHandler(async (_req, res) => {
    const status = await googleSheetsService.getStatus();
    res.json({ success: true, data: status });
  })
);

const configSchema = z.object({
  enabled: z.boolean().optional(),
  spreadsheetId: z.string().trim().optional(),
  webhookUrl: z.string().trim().optional(),
  tabName: z.string().trim().min(1).max(100).optional()
});

router.patch(
  '/config',
  asyncHandler(async (req, res) => {
    const body = configSchema.parse(req.body);
    const update: Record<string, unknown> = { updatedBy: req.user!.id };
    if (body.enabled !== undefined) update['googleSheets.enabled'] = body.enabled;
    if (body.spreadsheetId !== undefined) update['googleSheets.spreadsheetId'] = body.spreadsheetId;
    if (body.webhookUrl !== undefined) update['googleSheets.webhookUrl'] = body.webhookUrl;
    if (body.tabName !== undefined) update['googleSheets.tabName'] = body.tabName;

    await SystemSettingModel.findOneAndUpdate(
      { key: 'GLOBAL' },
      { $set: update },
      { new: true, upsert: true }
    );
    const status = await googleSheetsService.getStatus();
    res.json({ success: true, data: status });
  })
);

router.post(
  '/test',
  asyncHandler(async (_req, res) => {
    const result = await googleSheetsService.testConnection();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/sync-all',
  asyncHandler(async (_req, res) => {
    const result = await googleSheetsService.resyncAllTransactions();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/sync-clients',
  asyncHandler(async (_req, res) => {
    const result = await googleSheetsService.syncClients();
    res.json({ success: true, data: result });
  })
);

export default router;
