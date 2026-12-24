import { keysStartingWith, readJson, removeKey, writeJson } from './storage';

/**
 * Unsaved note changes kept on this device (R44 AC5, design §22.5). Written when a save STARTS and removed when it
 * succeeds — so going offline, closing the page or leaving the tab mid-save loses nothing: the next visit to that
 * note restores the draft (or, if someone changed the note meanwhile, offers the conflict choice).
 * Keyed by user + group, and all removed on sign-out (private notes must not stay on a shared phone).
 */
const PREFIX = 'note-draft:';

export interface NoteDraft {
  html: string;
  /** The server version the draft was based on. */
  base: number;
}

export function noteDraftKey(userId: string, groupId: string, month: string, scope: string): string {
  return `${PREFIX}${userId}:${groupId}:${month}:${scope}`;
}

export function readNoteDraft(key: string): NoteDraft | null {
  const draft = readJson(key) as NoteDraft | null;
  return draft && typeof draft.html === 'string' && typeof draft.base === 'number' ? draft : null;
}

export function writeNoteDraft(key: string, draft: NoteDraft): void {
  writeJson(key, draft); // full or blocked: the save itself still runs; only the offline safety net is missing
}

export const removeNoteDraft = removeKey;

/** Sign-out: forget every draft on this device. */
export function clearNoteDrafts(): void {
  keysStartingWith(PREFIX).forEach(removeKey);
}

export interface StoredNoteDraft {
  key: string;
  month: string;
  scope: string;
  draft: NoteDraft;
}

/** Every draft of this user in this group — what the background sync sends (design §22.5 v13.2). */
export function listNoteDrafts(userId: string, groupId: string): StoredNoteDraft[] {
  const prefix = `${PREFIX}${userId}:${groupId}:`;
  return keysStartingWith(prefix).flatMap((key) => {
    const [month, scope] = key.slice(prefix.length).split(':');
    const draft = readNoteDraft(key);
    return month && scope && draft ? [{ key, month, scope, draft }] : [];
  });
}
