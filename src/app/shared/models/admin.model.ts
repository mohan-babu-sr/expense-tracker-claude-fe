import { GroupSummary, UserRole, UserStatus } from './auth.model';

/** GET /admin/groups row (R13 AC6). */
export interface AdminGroup extends GroupSummary {
  memberCount: number;
  pendingCount: number;
  createdAt: string;
}

/** GET /admin/users row: the account (no secrets) + its group's name / code. */
export interface AdminUser {
  id: string;
  name: string;
  mobile: string;
  /** v17.6 (R81 AC10): null = "No group" (left or removed); Edit › Group puts them into one. */
  groupId: string | null;
  role: UserRole;
  status: UserStatus;
  group: GroupSummary | null;
  createdAt: string;
  /** Fingerprint / Face ID devices (R26 AC9). */
  passkeyCount: number;
  /** Verified email for "Forgot PIN" (R61 AC9); null = none. */
  email?: string | null;
}

export interface AdminUserQuery {
  /** Searches name, mobile or email (R61 AC9). */
  q?: string;
  groupId?: string;
  status?: UserStatus;
}

export interface AdminUserCreate {
  name: string;
  mobile: string;
  pin: string;
  groupId: string;
}

/** Only the admin can change mobile or group (R13 AC4, AC6). A new mobile / group signs the user out. */
export interface AdminUserUpdate {
  name: string;
  mobile: string;
  /** Left out = unchanged (v17.6: someone with no group keeps none until the admin picks one). */
  groupId?: string;
}
