/**
 * v16.2 (R67 AC1, design §31.9): "How a month works" is shown once, after creating a group. Create account writes
 * 'show' for the new user; Home writes 'seen' before opening the sheet. Per user, on this device only.
 */
const key = (userId: string) => `expense-tracker.first-run.${userId}`;

export function markFirstRun(userId: string): void {
  try {
    localStorage.setItem(key(userId), 'show');
  } catch {
    // storage blocked: no sheet — the Get started list still guides
  }
}

/** True once: the flag was 'show' — it is set to 'seen' here, so it never opens twice. */
export function takeFirstRun(userId: string): boolean {
  try {
    if (localStorage.getItem(key(userId)) !== 'show') return false;
    localStorage.setItem(key(userId), 'seen');
    return true;
  } catch {
    return false;
  }
}
