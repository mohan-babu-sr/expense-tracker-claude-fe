import { signal } from '@angular/core';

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

/** v16.8 (R73 AC5): Settings › App & display › Vibrate on taps — SettingsService keeps it in step. */
export const hapticsOn = signal(true);

/**
 * A short "tap" feel (R38 AC4: swipe, select, done; R73 AC5: every number-pad key). Off when the setting is off —
 * the setting decides, not Reduce motion (a tap is not motion).
 * - Android: the Vibration API.
 * - iPhone (no Vibration API): iOS 18+ plays its own tick when a native `<input type="checkbox" switch>` is toggled,
 *   also through its label — so a hidden one is added, clicked and removed. Unofficial: if a later iOS drops it,
 *   nothing happens. Must run inside the tap's own event handler (iOS only plays it for a user gesture).
 */
export function haptic(ms = 15): void {
  if (!hapticsOn() || typeof navigator === 'undefined' || typeof document === 'undefined') return;
  if (typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // some browsers throw before the first user gesture — not worth anything
    }
    return;
  }
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.appendChild(input);
  document.body.appendChild(label);
  try {
    label.click();
  } finally {
    label.remove();
  }
}
