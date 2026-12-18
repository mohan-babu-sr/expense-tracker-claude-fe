/**
 * v17.5 (R80 AC2, design §40.3): the name shown for someone whose account no longer exists (deleted, or a join
 * request that was cancelled). The API sends their expenses with `user: null`; salaries already arrive with this
 * name from the server (plan.ts). A disabled or moved person still has a name and keeps it (R23 lock texts).
 */
export const FORMER_MEMBER = 'Former member';

/** The payer's name, or "Former member" when the account is gone. */
export const payerName = (user: { name: string } | null | undefined): string => user?.name ?? FORMER_MEMBER;
