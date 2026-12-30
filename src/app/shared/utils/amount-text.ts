import { normaliseExpression } from './amount-expression';

const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const paise = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1200 → "₹1,200", 1200.5 → "₹1,200.50". What I type is never hidden by privacy mode (R48 AC2), so not the currency pipe. */
export function rupees(value: number): string {
  return `₹${(Number.isInteger(value) ? whole : paise).format(value)}`;
}

/** Commas while typing (v24.0, R119 AC1): "120000+4500" → "1,20,000+4,500"; what comes after a "." stays as typed. */
export function groupDigits(text: string): string {
  return text.replace(/(\d+)(\.\d*)?/g, (_, n: string, rest = '') => n.replace(/\B(?=(\d\d)*\d{3}$)/g, ',') + rest);
}

/** Position in the text with commas behind the first `n` characters of the text without. */
function caretAfter(shown: string, n: number): number {
  let i = 0;
  for (let seen = 0; seen < n && i < shown.length; i++) if (shown[i] !== ',') seen++;
  return i;
}

/**
 * The field after a key: its plain text, how it is shown, and where the caret goes: behind the same digit as before the commas moved.
 * Deleting a comma deletes the digit beside it, else the key would seem dead.
 */
export function typedAmount(before: string, field: string, caret: number, inputType?: string): { text: string; shown: string; caret: number } {
  let text = normaliseExpression(field);
  let at = normaliseExpression(field.slice(0, caret)).length;
  if (text === before && field.length < groupDigits(before).length) {
    if (inputType === 'deleteContentBackward' && at > 0) {
      text = text.slice(0, at - 1) + text.slice(at);
      at--;
    } else if (inputType === 'deleteContentForward') text = text.slice(0, at) + text.slice(at + 1);
  }
  const shown = groupDigits(text);
  return { text, shown, caret: caretAfter(shown, at) };
}
