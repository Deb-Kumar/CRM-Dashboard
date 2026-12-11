import bcrypt from 'bcryptjs';
import { env } from './env.js';
import { connectDatabase, disconnectDatabase } from './db.js';
import { ROLES } from './constants.js';
import { UserModel } from '../modules/users/user.model.js';
import { SystemSettingModel } from '../modules/settings/systemSetting.model.js';
import { chartOfAccountService } from '../modules/chart-of-accounts/chartOfAccount.service.js';

/**
 * Production bootstrap script:
 * Initializes standard Chart of Accounts, global system settings,
 * and creates the initial ADMIN user only if no ADMIN exists yet.
 */
async function bootstrapDatabase() {
  await connectDatabase(env.MONGODB_URI);

  await chartOfAccountService.ensureDefaultAccounts();
  await SystemSettingModel.findOneAndUpdate(
    { key: 'GLOBAL' },
    { $setOnInsert: { key: 'GLOBAL' } },
    { upsert: true, new: true }
  );

  const existingAdmin = await UserModel.findOne({ role: ROLES.ADMIN });
  if (!existingAdmin) {
    const adminName = process.env.SEED_ADMIN_NAME || 'System Administrator';
    const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@need82.local').toLowerCase().trim();
    const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@1234';

    await UserModel.create({
      name: adminName,
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      role: ROLES.ADMIN,
      permissions: [],
      status: 'ACTIVE'
    });
    console.log(`Initial ADMIN created: ${adminEmail}`);
  } else {
    console.log(`ADMIN already exists: ${existingAdmin.email}`);
  }

  console.log('Bootstrap completed (Chart of Accounts + Global Settings + Admin ready).');
  await disconnectDatabase();
}

bootstrapDatabase().catch((err) => {
  console.error('Bootstrap error:', err);
  process.exit(1);
});
