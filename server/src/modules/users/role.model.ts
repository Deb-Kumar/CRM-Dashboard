import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IRole extends Document {
  _id: Types.ObjectId;
  name: string;
  label: string;
  description?: string;
  defaultPermissions: string[];
  isSystem: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const roleSchema = new Schema<IRole>(
  {
    name: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 50 },
    label: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 200 },
    defaultPermissions: { type: [String], default: [] },
    isSystem: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  {
    timestamps: true,
    collection: 'roles'
  }
);

export const RoleModel =
  (mongoose.models.Role as mongoose.Model<IRole>) || mongoose.model<IRole>('Role', roleSchema);
