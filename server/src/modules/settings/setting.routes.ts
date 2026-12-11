import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { ALL_ACCOUNTS_PERMISSIONS, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';
import { SystemSettingModel } from './systemSetting.model.js';

const router = Router();
router.use(authenticate);

const updateSettingsSchema = z.object({
  companyProfile: z
    .object({
      name: z.string().trim().min(2).optional(),
      email: z.string().email().optional(),
      phone: z.string().trim().optional(),
      address: z.string().trim().optional(),
      taxId: z.string().trim().optional(),
      defaultCurrency: z.string().trim().length(3).optional()
    })
    .optional(),
  approvalThresholds: z
    .object({
      highValueBookingMinor: z.number().int().min(0).optional(),
      highValueExpenseMinor: z.number().int().min(0).optional(),
      largeTransferMinor: z.number().int().min(0).optional(),
      requireMakerChecker: z.boolean().optional()
    })
    .optional(),
  creditPolicies: z
    .object({
      defaultCreditLimitMinor: z.number().int().min(0).optional(),
      defaultMinBalanceMinor: z.number().int().min(0).optional(),
      blockOverdueClients: z.boolean().optional(),
      allowCreditBookingByDefault: z.boolean().optional()
    })
    .optional()
});

async function ensureGlobalSettings() {
  let doc = await SystemSettingModel.findOne({ key: 'GLOBAL' });
  if (!doc) {
    doc = await SystemSettingModel.create({ key: 'GLOBAL' });
  }
  return doc;
}

router.get(
  '/',
  requireRole(ROLES.ADMIN),
  asyncHandler(async (_req, res) => {
    const settings = await ensureGlobalSettings();
    res.json({
      success: true,
      data: {
        settings,
        availablePermissions: ALL_ACCOUNTS_PERMISSIONS
      }
    });
  })
);

router.patch(
  '/',
  requireRole(ROLES.ADMIN),
  validateBody(updateSettingsSchema),
  asyncHandler(async (req, res) => {
    const settings = await ensureGlobalSettings();
    const prev = settings.toObject();

    if (req.body.companyProfile) {
      settings.companyProfile = { ...settings.companyProfile, ...req.body.companyProfile };
    }
    if (req.body.approvalThresholds) {
      settings.approvalThresholds = {
        ...settings.approvalThresholds,
        ...req.body.approvalThresholds
      };
    }
    if (req.body.creditPolicies) {
      settings.creditPolicies = { ...settings.creditPolicies, ...req.body.creditPolicies };
    }
    settings.updatedBy = req.user!.id as any;
    await settings.save();

    await auditLogService.record({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'SYSTEM_SETTINGS_UPDATED',
      module: 'SETTINGS',
      entityType: 'SystemSetting',
      entityId: settings._id.toString(),
      previousState: prev,
      newState: req.body
    });

    res.json({ success: true, data: settings });
  })
);

export default router;
