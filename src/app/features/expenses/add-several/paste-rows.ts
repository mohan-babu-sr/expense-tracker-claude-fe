import { PAYMENT_METHODS } from '../../../shared/constants';
import { Category, PaymentMethod } from '../../../shared/models';

/** Grid columns that take pasted text, in order (R55 AC4): Date · Amount · Category · Merchant · Note · Payment. */
export const PASTE_COLUMNS = ['date', 'amount', 'categoryId', 'merchant', 'note', 'paymentMethod'] as const;
export type PasteColumn = (typeof PASTE_COLUMNS)[number];

/** One cell read from the clipboard: a value to set, or why it couldn't be read (the cell stays marked). */
export type PastedCell = { value: string | number | null } | { error: string };

const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/** Splits spreadsheet text into rows of cells (tab-separated, one line per row; a trailing newline adds nothing). */
export function splitClipboard(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => line.split('\t'));
}

/** Pasted text needs the grid treatment only when it holds more than one cell. */
export function isMultiCell(text: string): boolean {
  return /[\t\n]/.test(text.replace(/\r?\n$/, ''));
}

/**
 * "3/12/2026" (day first — India), "2026-12-03" or "3 Dec" / "3 December" (this year; last year when that would be
 * in the future). Returns `YYYY-MM-DD` or null.
 */
export function parseDate(text: string, today: string): string | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (match) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += 2000;
  } else if ((match = /^(\d{1,2})\s+([a-z]{3,9})\.?(?:\s+(\d{4}))?$/i.exec(t))) {
    d = Number(match[1]);
    const name = match[2].toLowerCase(); // "Dec", "dec", "December" — the start of a month's name, 3 letters at least
    m = MONTHS.findIndex((full) => full.startsWith(name)) + 1;
    if (!m) return null;
    y = match[3] ? Number(match[3]) : Number(today.slice(0, 4));
    if (!match[3] && iso(y, m, d) > today) y -= 1; // "28 Dec" typed in January = last December
  } else {
    return null;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null; // 31/2
  return iso(y, m, d);
}

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "₹1,200.50", "1200" → 1200.5; anything else → null. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, '').replace(/^rs\.?/i, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/**
 * One pasted cell for one column. Names are matched ignoring case and spaces at the ends; nothing is guessed — an
 * unknown name or an unreadable date is reported instead (R55 AC4).
 */
export function readCell(column: PasteColumn, raw: string, categories: Category[], today: string): PastedCell {
  const text = raw.trim();
  switch (column) {
    case 'date': {
      if (!text) return { value: null };
      const date = parseDate(text, today);
      return date ? { value: date } : { error: `Can't read the date "${text}"` };
    }
    case 'amount': {
      if (!text) return { value: null };
      const amount = parseAmount(text);
      return amount !== null ? { value: amount } : { error: `Can't read the amount "${text}"` };
    }
    case 'categoryId': {
      if (!text) return { value: '' };
      const found = categories.find((c) => c.name.trim().toLowerCase() === text.toLowerCase());
      return found ? { value: found.id } : { error: `Unknown category "${text}"` };
    }
    case 'paymentMethod': {
      if (!text) return { value: null };
      const key = text.toLowerCase().replace(/[\s-]/g, '');
      const found = PAYMENT_METHODS.find(
        (p) => p.value.toLowerCase() === key || p.label.toLowerCase().replace(/[\s-]/g, '') === key,
      );
      return found ? { value: found.value as PaymentMethod } : { error: `Unknown payment method "${text}"` };
    }
    default:
      return { value: text };
  }
}
