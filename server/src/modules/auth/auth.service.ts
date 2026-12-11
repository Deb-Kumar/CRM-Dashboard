import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { ROLES } from '../../config/constants.js';
import { AppError } from '../../utils/AppError.js';
import { UserModel, type IUser, type RefreshTokenRecord } from '../users/user.model.js';
import { auditLogService } from '../audit-logs/auditLog.service.js';

interface RefreshTokenPayload {
  sub: string;
  familyId: string;
  type: 'refresh';
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseDurationMs(expr: string, fallbackMs: number): number {
  const match = expr.match(/^(\d+)([smhd])$/);
  if (!match) return fallbackMs;
  const val = Number(match[1]);
  const unit = match[2];
  const mult = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
  return val * mult;
}

function signAccessToken(user: IUser): string {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      type: 'access',
      jti: crypto.randomUUID()
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

function signRefreshToken(userId: string, familyId: string): string {
  return jwt.sign(
    {
      sub: userId,
      familyId,
      type: 'refresh',
      jti: crypto.randomUUID()
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

export function sanitizeUser(user: IUser) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: user.permissions,
    clientId: user.clientId ? user.clientId.toString() : null,
    status: user.status,
    lastLoginAt: user.role === ROLES.CLIENT ? undefined : user.lastLoginAt
  };
}

export const authService = {
  async login(email: string, password: string, meta?: { ip?: string; userAgent?: string }) {
    const user = await UserModel.findOne({ email: email.toLowerCase().trim() }).select(
      '+passwordHash +refreshTokenHashes'
    );
    if (!user) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError('User account is inactive or locked', 403, 'ACCOUNT_DISABLED');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const familyId = crypto.randomUUID();
    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user._id.toString(), familyId);
    const refreshExpiresAt = new Date(
      Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 86400000)
    );

    const now = new Date();
    user.refreshTokenHashes = (user.refreshTokenHashes || [])
      .filter((r: RefreshTokenRecord) => r.expiresAt > now)
      .slice(-9);
    user.refreshTokenHashes.push({
      tokenHash: hashToken(refreshToken),
      familyId,
      expiresAt: refreshExpiresAt,
      createdAt: now
    });
    if (user.role !== ROLES.CLIENT) {
      user.lastLoginAt = now;
    }
    await user.save();

    await auditLogService.record({
      userId: user._id.toString(),
      userRole: user.role,
      action: 'LOGIN',
      module: 'AUTH',
      entityType: 'User',
      entityId: user._id.toString(),
      metadata: meta
    });

    return {
      accessToken,
      refreshToken,
      user: sanitizeUser(user)
    };
  },

  async refresh(refreshToken: string) {
    let decoded: RefreshTokenPayload;
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
    } catch {
      throw new AppError('Invalid or expired refresh token', 401, 'REFRESH_INVALID');
    }

    if (decoded.type !== 'refresh' || !decoded.sub || !decoded.familyId) {
      throw new AppError('Invalid refresh token payload', 401, 'REFRESH_INVALID');
    }

    const user = await UserModel.findById(decoded.sub).select('+refreshTokenHashes');
    if (!user || user.status !== 'ACTIVE') {
      throw new AppError('User account not active', 401, 'UNAUTHORIZED');
    }

    const incomingHash = hashToken(refreshToken);
    const now = new Date();
    const existingIdx = (user.refreshTokenHashes || []).findIndex(
      (r: RefreshTokenRecord) => r.tokenHash === incomingHash && r.expiresAt > now
    );

    if (existingIdx === -1) {
      // Possible token reuse attack: revoke the entire family
      user.refreshTokenHashes = (user.refreshTokenHashes || []).filter(
        (r: RefreshTokenRecord) => r.familyId !== decoded.familyId
      );
      await user.save();
      throw new AppError('Refresh token revoked or reused', 401, 'REFRESH_REUSED');
    }

    // Rotate refresh token within the same family
    const newAccessToken = signAccessToken(user);
    const newRefreshToken = signRefreshToken(user._id.toString(), decoded.familyId);
    const refreshExpiresAt = new Date(
      Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 86400000)
    );

    user.refreshTokenHashes.splice(existingIdx, 1, {
      tokenHash: hashToken(newRefreshToken),
      familyId: decoded.familyId,
      expiresAt: refreshExpiresAt,
      createdAt: now
    });
    await user.save();

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      user: sanitizeUser(user)
    };
  },

  async logout(userId: string, refreshToken?: string, meta?: { ip?: string; userAgent?: string }) {
    const user = await UserModel.findById(userId).select('+refreshTokenHashes');
    if (user) {
      if (refreshToken) {
        const targetHash = hashToken(refreshToken);
        user.refreshTokenHashes = (user.refreshTokenHashes || []).filter(
          (r: RefreshTokenRecord) => r.tokenHash !== targetHash
        );
      } else {
        user.refreshTokenHashes = [];
      }
      await user.save();

      await auditLogService.record({
        userId: user._id.toString(),
        userRole: user.role,
        action: 'LOGOUT',
        module: 'AUTH',
        entityType: 'User',
        entityId: user._id.toString(),
        metadata: meta
      });
    }
  },

  async getMe(userId: string) {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'NOT_FOUND');
    }
    return sanitizeUser(user);
  },

  async updateProfile(userId: string, name: string) {
    const user = await UserModel.findByIdAndUpdate(
      userId,
      { name },
      { new: true, runValidators: true }
    );
    if (!user) {
      throw new AppError('User not found', 404, 'NOT_FOUND');
    }
    return sanitizeUser(user);
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await UserModel.findById(userId).select('+passwordHash +refreshTokenHashes');
    if (!user) {
      throw new AppError('User not found', 404, 'NOT_FOUND');
    }
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
    }
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.passwordChangedAt = new Date();
    user.refreshTokenHashes = [];
    await user.save();

    await auditLogService.record({
      userId: user._id.toString(),
      userRole: user.role,
      action: 'PASSWORD_CHANGED',
      module: 'AUTH',
      entityType: 'User',
      entityId: user._id.toString()
    });
  }
};
