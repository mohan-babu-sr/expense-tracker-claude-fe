import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

// ---- Accounts (R13) — same rules as the server's zod schemas (NFR3) ----

/** "98765 43210", "+91 98765-43210", "098765…" → "9876543210". Same as the server's normalizeMobile. */
export const normalizeMobile = (value: string): string =>
  value.replace(/[\s()-]/g, '').replace(/^(?:\+?91|0)(?=\d{10}$)/, '');

/** Indian mobile: 10 digits starting 6–9 (after normalizing). Error key: `mobile`. */
export function indianMobile(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v === null || v === '') return null;
  return /^[6-9]\d{9}$/.test(normalizeMobile(String(v))) ? null : { mobile: true };
}

/**
 * Email address (R61): something@domain.tld, max 254. A little stricter than Angular's Validators.email (which
 * accepts "a@b") so the form catches what the server's zod check refuses. Error key: `email`.
 */
export function emailAddress(control: AbstractControl): ValidationErrors | null {
  const v = String(control.value ?? '').trim();
  if (!v) return null;
  return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : { email: true };
}

/** "Mobile number or email" in one field (R61 AC5) — same rule as the server's `account`. Error key: `account`. */
export function mobileOrEmail(control: AbstractControl): ValidationErrors | null {
  const v = String(control.value ?? '').trim();
  if (!v) return null;
  if (/^[6-9]\d{9}$/.test(normalizeMobile(v))) return null;
  return emailAddress(control) ? { account: true } : null;
}

/** PIN: 4–6 digits (use with Validators.pattern). */
export const PIN_PATTERN = /^\d{4,6}$/;

/** R13 AC2 v13.2: one repeated digit or a straight run up/down (1111, 1234, 9876). Same as the server's isEasyPin. */
export function isEasyPin(pin: string): boolean {
  const d = [...pin].map(Number);
  const steps = d.slice(1).map((x, i) => x - d[i]);
  return steps.every((s) => s === 0) || steps.every((s) => s === 1) || steps.every((s) => s === -1);
}

/** New PINs only (not sign-in). Error key: `easyPin`. Only checks well-formed PINs, so the pattern error shows first. */
export function notEasyPin(control: AbstractControl): ValidationErrors | null {
  const v = String(control.value ?? '');
  return PIN_PATTERN.test(v) && isEasyPin(v) ? { easyPin: true } : null;
}

/** Group code: 6–20 letters, digits or "-" (use with Validators.pattern). */
export const GROUP_CODE_PATTERN = /^[A-Za-z0-9-]{6,20}$/;

/**
 * "Confirm PIN" must equal the sibling control `otherName`. Error key: `mismatch`.
 * The other control's changes must re-run it: `pin.valueChanges.subscribe(() => confirm.updateValueAndValidity())`.
 */
export function sameAs(otherName: string): ValidatorFn {
  return (control) => {
    const other = control.parent?.get(otherName);
    if (!other || !control.value) return null;
    return control.value === other.value ? null : { mismatch: true };
  };
}

/**
 * Rupee amounts may have at most 2 decimals (paise) — R1 AC1, R8 AC1.
 * "> 0" is a separate Validators.min(0.01). Same rule as the server's zod amountSchema (NFR3).
 */
export function twoDecimals(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v === null || v === '' || Number.isNaN(v)) return null;
  return Math.abs(v * 100 - Math.round(v * 100)) < 1e-6 ? null : { decimals: true };
}

/** The largest amount the API accepts (₹100 crore) — same limit as the server's zod amountSchema (v13.3, QA-EXP-001). */
export const MAX_AMOUNT = 1_00_00_00_000;

/** Refuses amounts above MAX_AMOUNT in the form, instead of letting the server answer "Amount is too large". */
export function maxAmount(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  return typeof v === 'number' && v > MAX_AMOUNT ? { tooLarge: true } : null;
}
