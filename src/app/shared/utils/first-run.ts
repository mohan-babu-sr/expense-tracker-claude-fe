import { readText, writeText } from './storage';

/**
 * v16.2 (R67 AC1, design §31.9): "How a month works" is shown once, after creating a group. Create account writes
 * 'show' for the new user; Home writes 'seen' before opening the sheet. Per user, on this device only.
 */
const key = (userId: string) => `expense-tracker.first-run.${userId}`;

export function markFirstRun(userId: string): void {
  writeText(key(userId), 'show'); // not saved: no sheet — the Get started list still guides
}

/** True once: the flag was 'show' — it is set to 'seen' here, so it never opens twice. */
export function takeFirstRun(userId: string): boolean {
  return readText(key(userId)) === 'show' && writeText(key(userId), 'seen');
}
