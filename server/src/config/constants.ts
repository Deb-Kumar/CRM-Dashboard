export const ROLES = {
  ADMIN: 'ADMIN',
  ACCOUNTS: 'ACCOUNTS',
  CLIENT: 'CLIENT'
} as const;

export type UserRole = (typeof ROLES)[keyof typeof ROLES] | (string & {});

export function isStaffRole(role: string): boolean {
  return role !== ROLES.ADMIN && role !== ROLES.CLIENT;
}

export const PERMISSIONS = {
  ACCOUNTS_READ: 'accounts:read',
  ACCOUNTS_CREATE: 'accounts:create',
  ACCOUNTS_TRANSFER: 'accounts:transfer',
  DEPOSITS_READ: 'deposits:read',
  DEPOSITS_VERIFY: 'deposits:verify',
  CLIENTS_READ: 'clients:read',
  CLIENTS_REPAYMENT: 'clients:repayment',
  CLIENTS_ADJUSTMENT_REQUEST: 'clients:adjustment_request',
  CLIENTS_AUTO_APPROVE_CONFIG: 'clients:auto_approve_config',
  BOOKINGS_READ: 'bookings:read',
  BOOKINGS_APPROVE: 'bookings:approve',
  PAYMENTS_MANAGE: 'payments:manage',
  TRANSACTIONS_READ: 'transactions:read',
  REPORTS_EXPORT: 'reports:export',
  RECONCILIATION_MANAGE: 'reconciliation:manage'
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_ACCOUNTS_PERMISSIONS: PermissionKey[] = Object.values(PERMISSIONS);

export const DEFAULT_CURRENCY = 'INR';
