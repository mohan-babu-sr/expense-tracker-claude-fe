import { keysStartingWith, readText, removeKey } from './storage';

/** Rows of Add several that aren't saved yet, per person (R55 AC8). The page itself reads and writes them (AddSeveralDraftService). */
const PREFIX = 'expense-tracker.add-several.';

export const addSeveralKey = (userId: string): string => PREFIX + userId;

export const hasAddSeveralDraft = (userId: string): boolean => !!readText(addSeveralKey(userId));

/** v19.8 (R106 AC4): signed out → all of them; somebody signs in → those of other people. */
export function clearAddSeveralDrafts(keepUserId?: string): void {
  keysStartingWith(PREFIX)
    .filter((key) => !keepUserId || key !== addSeveralKey(keepUserId))
    .forEach(removeKey);
}
