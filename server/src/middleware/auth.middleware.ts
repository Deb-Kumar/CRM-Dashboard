import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UserModel } from '../modules/users/user.model.js';
import { AppError } from '../utils/AppError.js';
import type { PermissionKey, UserRole } from '../config/constants.js';

interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: 'access';
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication token required', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError('Authentication token required', 401, 'UNAUTHORIZED');
    }

    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch {
      throw new AppError('Invalid or expired access token', 401, 'TOKEN_INVALID');
    }

    if (decoded.type !== 'access' || !decoded.sub) {
      throw new AppError('Invalid access token payload', 401, 'TOKEN_INVALID');
    }

    const user = await UserModel.findById(decoded.sub).lean();
    if (!user) {
      throw new AppError('User account no longer exists', 401, 'UNAUTHORIZED');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError('User account is inactive or locked', 403, 'ACCOUNT_DISABLED');
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role as UserRole,
      permissions: (user.permissions || []) as PermissionKey[],
      clientId: user.clientId ? user.clientId.toString() : undefined
    };

    next();
  } catch (err) {
    next(err);
  }
}
