import type { Request, Response, NextFunction } from 'express';
import { isStaffRole, ROLES, type PermissionKey, type UserRole } from '../config/constants.js';
import { AppError } from '../utils/AppError.js';

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }
    const roleAllowed =
      allowedRoles.includes(req.user.role) ||
      (allowedRoles.includes(ROLES.ACCOUNTS) && isStaffRole(req.user.role));
    if (!roleAllowed) {
      next(new AppError('Insufficient role privileges for this operation', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}

export function requirePermission(...requiredPermissions: PermissionKey[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }
    if (req.user.role === ROLES.ADMIN) {
      next();
      return;
    }
    if (!isStaffRole(req.user.role)) {
      next(new AppError('Permission denied', 403, 'FORBIDDEN'));
      return;
    }
    const hasAll = requiredPermissions.every((p) => req.user!.permissions.includes(p));
    if (!hasAll) {
      next(
        new AppError(
          `Missing required permission: ${requiredPermissions.join(', ')}`,
          403,
          'PERMISSION_DENIED'
        )
      );
      return;
    }
    next();
  };
}

export function resolveClientScope(req: Request, requestedClientId?: string): string {
  if (!req.user) {
    throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  if (req.user.role === ROLES.CLIENT) {
    if (!req.user.clientId) {
      throw new AppError('Client profile is not linked to this user', 403, 'CLIENT_NOT_LINKED');
    }
    if (requestedClientId && requestedClientId !== req.user.clientId) {
      throw new AppError('Access to another client record is forbidden', 403, 'CLIENT_ISOLATION_VIOLATION');
    }
    return req.user.clientId;
  }
  if (!requestedClientId) {
    throw new AppError('clientId is required', 400, 'VALIDATION_ERROR');
  }
  return requestedClientId;
}
