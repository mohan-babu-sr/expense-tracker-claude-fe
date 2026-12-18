import { UserRole } from './auth.model';

/** What members see about each other (GET /groups/current — design §8.3). */
export interface GroupMember {
  id: string;
  name: string;
  mobile: string;
  role: UserRole;
  /** v17.6 (R81 AC9): when they joined (ISO) — "Joined <date>" in the owner's member sheet; null while waiting. */
  joinedAt?: string | null;
}

/** The signed-in user's group: active members + join requests waiting for approval (R13 AC7). */
export interface CurrentGroup {
  id: string;
  name: string;
  code: string;
  /** Active members, A–Z. They are the "Spent by" choices for expenses (R13 AC9). */
  members: GroupMember[];
  pending: GroupMember[];
  /** R42 (v12): the not-counted category, or null. */
  notCountedCategoryId?: string | null;
  /** R43 AC1 (v12): owner's switch — false = it counts like any other category. */
  excludeNotCounted?: boolean;
}

/** PUT /groups/current/settings (R43 AC1) — owner only. */
export interface GroupSettings {
  notCountedCategoryId: string | null;
  excludeNotCounted: boolean;
}
