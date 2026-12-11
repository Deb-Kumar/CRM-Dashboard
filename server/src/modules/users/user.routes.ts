import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validateBody } from '../../middleware/validate.middleware.js';
import { ALL_ACCOUNTS_PERMISSIONS, isStaffRole, ROLES } from '../../config/constants.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { AppError } from '../../utils/AppError.js';
import { UserModel } from './user.model.js';
import { RoleModel } from './role.model.js';
import { AuditLogModel } from '../audit-logs/auditLog.model.js';
import { LedgerTransactionModel } from '../ledger/ledgerTransaction.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';

const router = Router();
router.use(authenticate, requireRole(ROLES.ADMIN));

const BUILTIN_STAFF_ROLES = [
  {
    name: ROLES.ACCOUNTS,
    label: 'ACCOUNTS',
    description: 'Permission-scoped day-to-day financial operations',
    defaultPermissions: ALL_ACCOUNTS_PERMISSIONS,
    isSystem: true
  },
  {
    name: ROLES.ADMIN,
    label: 'ADMIN',
    description: 'Super administrator with unrestricted system control',
    defaultPermissions: [],
    isSystem: true
  }
];

function normalizeRoleName(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function resolveValidStaffRole(rawRole: string): Promise<string> {
  const normalized = normalizeRoleName(rawRole);
  if (!normalized || normalized === ROLES.CLIENT) {
    throw new AppError('Invalid or disallowed staff role', 400, 'INVALID_ROLE');
  }
  if (normalized === ROLES.ADMIN || normalized === ROLES.ACCOUNTS) {
    return normalized;
  }
  const customRole = await RoleModel.findOne({ name: normalized }).lean();
  if (!customRole) {
    throw new AppError(`Role "${normalized}" does not exist. Create the role first.`, 400, 'ROLE_NOT_FOUND');
  }
  return customRole.name;
}

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(200).optional(),
  defaultPermissions: z
    .array(z.enum(ALL_ACCOUNTS_PERMISSIONS as [string, ...string[]]))
    .default(ALL_ACCOUNTS_PERMISSIONS)
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.string().trim().min(2).max(50).default('ACCOUNTS'),
  permissions: z.array(z.enum(ALL_ACCOUNTS_PERMISSIONS as [string, ...string[]])).default([])
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.string().trim().min(2).max(50).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']).optional(),
  permissions: z.array(z.enum(ALL_ACCOUNTS_PERMISSIONS as [string, ...string[]])).optional()
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8),
  reason: z.string().trim().min(3).max(200)
});

router.get(
  '/roles',
  asyncHandler(async (_req, res) => {
    const customRoles = await RoleModel.find().sort({ createdAt: 1 }).lean();
    res.json({
      success: true,
      data: [...BUILTIN_STAFF_ROLES, ...customRoles]
    });
  })
);

router.post(
  '/roles',
  validateBody(createRoleSchema),
  asyncHandler(async (req, res) => {
    const label = req.body.name.trim();
    const name = normalizeRoleName(label);
    if (name.length < 2) {
      throw new AppError('Role name must contain at least 2 alphanumeric characters', 400, 'INVALID_ROLE');
    }
    if (name === ROLES.ADMIN || name === ROLES.ACCOUNTS || name === ROLES.CLIENT) {
      throw new AppError(`"${name}" is a built-in system role and already exists`, 409, 'RESERVED_ROLE');
    }

    const exists = await RoleModel.findOne({ name });
    if (exists) {
      throw new AppError(`Role "${name}" already exists`, 409, 'DUPLICATE_ROLE');
    }

    const roleDoc = await RoleModel.create({
      name,
      label,
      description: req.body.description,
      defaultPermissions: req.body.defaultPermissions,
      isSystem: false,
      createdBy: req.user!.id
    });

    await auditLogService.record({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'ROLE_CREATED',
      module: 'USERS',
      entityType: 'Role',
      entityId: roleDoc._id.toString(),
      newState: {
        name: roleDoc.name,
        label: roleDoc.label,
        defaultPermissions: roleDoc.defaultPermissions
      }
    });

    res.status(201).json({ success: true, data: roleDoc });
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const query: Record<string, unknown> = {};
    if (req.query.role) {
      query.role = String(req.query.role).toUpperCase();
    } else if (req.query.excludeRole) {
      const excluded = String(req.query.excludeRole)
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean);
      if (excluded.length === 1) {
        query.role = { $ne: excluded[0] };
      } else if (excluded.length > 1) {
        query.role = { $nin: excluded };
      }
    }
    if (req.query.status) query.status = req.query.status;

    const [items, total] = await Promise.all([
      UserModel.find(query).sort({ createdAt: -1 }).skip(pag.skip).limit(pag.limit).lean(),
      UserModel.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: items,
      meta: buildPaginationMeta(total, pag.page, pag.limit)
    });
  })
);

router.post(
  '/',
  validateBody(createUserSchema),
  asyncHandler(async (req, res) => {
    const email = req.body.email.toLowerCase().trim();
    const exists = await UserModel.findOne({ email });
    if (exists) throw new AppError('User email already exists', 409, 'DUPLICATE_EMAIL');

    const resolvedRole = await resolveValidStaffRole(req.body.role);
    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const user = await UserModel.create({
      name: req.body.name,
      email,
      passwordHash,
      role: resolvedRole,
      permissions: isStaffRole(resolvedRole) ? req.body.permissions : [],
      status: 'ACTIVE',
      createdBy: req.user!.id
    });

    await auditLogService.record({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'USER_CREATED',
      module: 'USERS',
      entityType: 'User',
      entityId: user._id.toString(),
      newState: { email: user.email, role: user.role, permissions: user.permissions }
    });

    const sanitized = await UserModel.findById(user._id).lean();
    res.status(201).json({ success: true, data: sanitized });
  })
);

router.patch(
  '/:id',
  validateBody(updateUserSchema),
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.params.id);
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

    if (user._id.toString() === req.user!.id) {
      if (req.body.status && req.body.status !== 'ACTIVE') {
        throw new AppError('Administrators cannot deactivate or lock their own account', 400, 'SELF_MODIFICATION_FORBIDDEN');
      }
      if (req.body.role && normalizeRoleName(req.body.role) !== ROLES.ADMIN) {
        throw new AppError('Administrators cannot demote their own role', 400, 'SELF_MODIFICATION_FORBIDDEN');
      }
    }

    const prevState = {
      name: user.name,
      role: user.role,
      status: user.status,
      permissions: user.permissions
    };

    if (req.body.name !== undefined) user.name = req.body.name;
    if (req.body.status !== undefined) user.status = req.body.status;
    if (req.body.role !== undefined && user.role !== ROLES.CLIENT) {
      user.role = await resolveValidStaffRole(req.body.role);
      if (!isStaffRole(user.role)) {
        user.permissions = [];
      }
    }
    if (req.body.permissions !== undefined && isStaffRole(user.role)) {
      user.permissions = req.body.permissions;
    }

    await user.save();

    await auditLogService.record({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'USER_UPDATED_PERMISSIONS',
      module: 'USERS',
      entityType: 'User',
      entityId: user._id.toString(),
      previousState: prevState,
      newState: {
        name: user.name,
        role: user.role,
        status: user.status,
        permissions: user.permissions
      }
    });

    res.json({ success: true, data: user });
  })
);

router.post(
  '/:id/reset-password',
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.params.id).select('+refreshTokenHashes');
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');

    user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    user.passwordChangedAt = new Date();
    user.refreshTokenHashes = [];
    await user.save();

    await auditLogService.record({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'USER_ACCESS_RESET',
      module: 'USERS',
      entityType: 'User',
      entityId: user._id.toString(),
      reason: req.body.reason
    });

    res.json({ success: true, data: { message: 'User password reset and sessions revoked' } });
  })
);

router.get(
  '/:id/activity',
  asyncHandler(async (req, res) => {
    const pag = parsePagination(req.query as Record<string, unknown>);
    const [logs, approvals, total] = await Promise.all([
      AuditLogModel.find({ userId: req.params.id })
        .sort({ createdAt: -1 })
        .skip(pag.skip)
        .limit(pag.limit)
        .lean(),
      LedgerTransactionModel.find({ approvedBy: req.params.id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      AuditLogModel.countDocuments({ userId: req.params.id })
    ]);

    res.json({
      success: true,
      data: { logs, approvals },
      meta: buildPaginationMeta(total, pag.page, pag.limit)
    });
  })
);

export default router;
