import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { ROLES, type PermissionKey, type UserRole } from '../../config/constants.js';

export interface RefreshTokenRecord {
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  permissions: PermissionKey[];
  clientId?: Types.ObjectId | null;
  status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  refreshTokenHashes: RefreshTokenRecord[];
  lastLoginAt?: Date;
  passwordChangedAt?: Date;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<RefreshTokenRecord>(
  {
    tokenHash: { type: String, required: true },
    familyId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    permissions: { type: [String], default: [] },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', default: null },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'LOCKED'],
      default: 'ACTIVE'
    },
    refreshTokenHashes: { type: [refreshTokenSchema], default: [], select: false },
    lastLoginAt: { type: Date },
    passwordChangedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'users'
  }
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ clientId: 1 });

export const UserModel =
  (mongoose.models.User as mongoose.Model<IUser>) || mongoose.model<IUser>('User', userSchema);
