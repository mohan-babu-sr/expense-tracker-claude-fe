/**
 * This device's `localStorage`, without ever failing (v18.7, R94 AC1, design §54.1): a browser may block it (private mode,
 * strict settings) or it may be full. Callers still check what they read: it can be old or changed by hand.
 */

/** The saved text; null = nothing saved; undefined = storage is blocked. */
export function readText(key: string): string | null | undefined {
  try {
    return localStorage.getItem(key);
  } catch {
    return undefined;
  }
}

/** False = not saved: it lasts for this visit only. */
export function writeText(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** The saved value, unchecked; null when missing, broken or blocked. */
export function readJson(key: string): unknown {
  try {
    return JSON.parse(readText(key) ?? 'null');
  } catch {
    return null;
  }
}

export const writeJson = (key: string, value: unknown): boolean => writeText(key, JSON.stringify(value));

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // blocked: nothing was kept
  }
}

export function keysStartingWith(prefix: string): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(prefix));
  } catch {
    return [];
  }
}
