/** Accounts & sessions — API shapes from design §8.3 (R13). */

import type { UnpaidCard } from './card.model';

export type UserRole = 'owner' | 'member';
export type UserStatus = 'pending' | 'active' | 'disabled';

/** What I want notifications about — account-wide, all my devices (R28 AC2, design §16.2). */
export interface NotifyPrefs {
  budget: boolean;
  /** Month recap on the 1st (R32, v10). */
  recap: boolean;
}

/** Safe to spend and upcoming payments (R43 AC2, v12): don't include / show a separate line / subtract them. */
export type SafeToSpendMode = 'ignore' | 'show' | 'subtract';

/** Personal app preferences (v12) — PUT /me/prefs. */
export interface UserPrefs {
  safeToSpend: SafeToSpendMode;
}

/** Get started's steps, in the order of the list (R52). */
export type SetupStepId = 'salary' | 'expense' | 'limits' | 'regular' | 'goal' | 'reminders';
/** v19.7 (R105 AC1): how this member left Get started, for the group it names — PUT /me/setup. */
export interface UserSetup {
  groupId: string;
  state: 'open' | 'done' | 'hidden';
  skipped: SetupStepId[];
}

export interface AppUser {
  id: string;
  name: string;
  mobile: string;
  /** v17.6 (R81 AC7): null = "no group yet" (left or removed). */
  groupId: string | null;
  role: UserRole;
  status: UserStatus;
  /** Notification choices (R28); the server fills defaults. */
  notify: NotifyPrefs;
  /** v12 (R43 AC2); missing from an older server → treat as defaults. */
  prefs?: UserPrefs;
  /** Missing = the list was never shown, or an older server. */
  setup?: UserSetup | null;
  /** Verified email for "Forgot PIN" (R61); null = none yet. Missing from an older server → treat as null. */
  email?: string | null;
  /** The Terms / Privacy version they agreed to; null = an account from before v17.3. */
  consentVersion?: number | null;
  /** v18.4 (R91 AC5): added by the admin and hasn't agreed yet. */
  mustAgree?: boolean;
}

export interface GroupSummary {
  id: string;
  name: string;
  code: string;
  /** `YYYY-MM` the monthly plan / savings start (R17 AC3); only in /auth/me (v10, R31). */
  planStartMonth?: string | null;
  /** R42 / R43 AC1 (v12) — also in /auth/me so the app knows it from start-up. */
  notCountedCategoryId?: string | null;
  excludeNotCounted?: boolean;
}

/** v17.6 (R81 AC7): why someone has no group — the "no group yet" page says it. */
export interface GroupExit {
  groupName: string;
  reason: 'left' | 'removed';
  /** ISO date-time. */
  at: string;
}

/** GET /auth/me for a user. */
export interface UserMe {
  kind: 'user';
  user: AppUser;
  group: GroupSummary | null;
  status: UserStatus;
  /** v17.6: set after leaving or being removed (kept while a new request waits); missing from an older server. */
  groupExit?: GroupExit | null;
  /** Registered fingerprint / Face ID devices (R26 AC6, R27 AC1). */
  passkeyCount: number;
}

/** GET /auth/me for the admin. */
export interface AdminMe {
  kind: 'admin';
  username: string;
  mustChangePassword: boolean;
}

export type Me = UserMe | AdminMe;

/** A fingerprint / Face ID device in Settings (R26 AC3, design §15.3 GET /me/passkeys). */
export interface PasskeyDevice {
  id: string;
  /** e.g. "Chrome on Android". */
  deviceName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export type RegisterGroup = { mode: 'create'; name: string; code: string } | { mode: 'join'; code: string };

/** POST /auth/register/start (R61 AC4) — the sign-up form, incl. the email the code goes to. */
export interface RegisterInput {
  name: string;
  mobile: string;
  email: string;
  pin: string;
  group: RegisterGroup;
  /** v17.3 (R78 AC4): the version of the Terms + Privacy policy agreed to (`LEGAL.version`). */
  consentVersion: number;
}

/** 202 answer of the requests that email a code (R61): the address it went to, as the server saved it. */
export interface CodeSent {
  email: string;
}

/** v19.8 (R106 AC1): the emailed sign-up code works only together with this token. */
export interface SignUpCodeSent extends CodeSent {
  signUpToken: string;
}

/** GET /me/delete-preview (v17.5, R80 AC1, design §40.1) — what deleting my account will do. */
export interface DeletePreview {
  /** No other active member: the group and everything in it are deleted too. */
  lastMember: boolean;
  groupName: string;
  /** I'm the owner and others remain: the member who joined earliest takes over. */
  nextOwner: { id: string; name: string } | null;
  /** Only when `lastMember`: people waiting to join, who are turned away. */
  pendingCount: number;
  /** v26.0 (R122 AC16): my cards that are not paid yet. While there is one, neither is possible. Not in the admin's preview. */
  cards?: UnpaidCard[];
  /** I have cards here: they are closed with it. */
  closesCards?: boolean;
}

/** POST /me/delete — the PIN, or the Face ID / fingerprint answer to the 'verify' challenge. */
export type DeleteConfirm = { pin: string } | { passkey: unknown };
