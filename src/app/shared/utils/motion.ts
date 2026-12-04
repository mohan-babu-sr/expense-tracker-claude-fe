/**
 * Motion & feedback helpers (R38, design §19.7). Every effect in the app goes through these, so the device's
 * "Reduce motion" setting turns all of them off in one place (R38 AC6).
 */

/** True when the device asks for less motion (or we're not in a browser). */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * R38 AC3: true the FIRST time `key` is celebrated on this device (then remembered in localStorage as
 * `celebrated:<key>`), false after that and always with Reduce motion. Keys (design §19.7):
 * `regular:<group>:<YYYY-MM>`, `recap:<YYYY-MM>`, `goal:<group>:<target>`.
 */
export function celebrateOnce(key: string): boolean {
  const storageKey = `celebrated:${key}`;
  try {
    if (localStorage.getItem(storageKey)) return false;
    localStorage.setItem(storageKey, '1');
  } catch {
    return false; // storage blocked: better no confetti than confetti on every visit
  }
  return !prefersReducedMotion();
}

/**
 * A short "tap" feel on phones that support it (Android; iPhone ignores it). Skipped with Reduce motion.
 * R38 AC4: save, delete, Upcoming done — and pull to refresh.
 */
export function haptic(ms = 15): void {
  if (prefersReducedMotion() || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(ms);
  } catch {
    // some browsers throw before the first user gesture — not worth anything
  }
}
