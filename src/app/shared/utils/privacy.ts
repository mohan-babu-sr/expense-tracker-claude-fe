import { signal } from '@angular/core';

/**
 * v14.0 — Privacy mode (R48, design §25.4): one switch that hides every amount in the app.
 *
 * A plain module-level signal (not only a service) on purpose: amounts are formatted in many places that create
 * their own formatter — `new InrCurrencyPipe()` in other pipes, `inrExact()` in messages, the count-up directive, the
 * chart helpers. They all go through `InrCurrencyPipe` / `maskedMoney()`, which read this signal, so nothing can be
 * missed and every `computed()` that formats an amount updates by itself when it flips.
 * SettingsService owns the value (saved on this device) and sets it; everything else only reads it.
 *
 * It's a screen cover, not security (R48 AC4): the real numbers are still in the page's data.
 */
export const amountsHidden = signal(false);

/** What a hidden amount looks like — the same mask as hidden salaries (R22). */
export const MONEY_MASK = '₹ ••••';

/** `format()` unless amounts are hidden; `whenHidden` lets chart labels disappear ('') instead of repeating the mask. */
export function maskedMoney(format: () => string, whenHidden = MONEY_MASK): string {
  return amountsHidden() ? whenHidden : format();
}

/** v19.6 (R104 AC10): a ready-made sentence from the server, with its amounts covered while they are hidden. */
export const maskAmounts = (text: string): string => (amountsHidden() ? text.replace(/₹[\d,]+(\.\d+)?/g, MONEY_MASK) : text);
