export type UserRole = 'ADMIN' | 'ACCOUNTS' | 'CLIENT' | (string & {});

export function isStaffRole(role?: string | null): boolean {
  return Boolean(role && role !== 'ADMIN' && role !== 'CLIENT');
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  clientId: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  lastLoginAt?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}
