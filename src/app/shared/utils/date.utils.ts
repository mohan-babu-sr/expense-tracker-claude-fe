/**
 * Client-side date helpers. Same conventions as the API (design §0):
 * dates are `YYYY-MM-DD`, months are `YYYY-MM`, both in the user's LOCAL calendar.
 * (Never use `toISOString()` for a calendar date — it converts to UTC and can shift the day in IST.)
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Local Date → `YYYY-MM-DD`. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `YYYY-MM-DD` → local Date at midnight (for the datepicker). */
export function fromIsoDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** v19.8 (R106 AC7): the first day an entry can have; the server says the same. Earlier years are typing mistakes. */
export const EARLIEST_DATE = '2000-01-01';

/** Today as `YYYY-MM-DD`. */
export function todayIso(): string {
  return toIsoDate(new Date());
}

/** addDaysIso('2026-11-01', -1) → '2026-10-31'. */
export function addDaysIso(value: string, days: number): string {
  const d = fromIsoDate(value);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/**
 * Whole days from today (local calendar) to `value`: 0 = today, 1 = tomorrow, -3 = three days ago (R14 AC2).
 * Both dates are local midnights, so rounding absorbs the 23/25-hour days of DST countries.
 */
export function daysUntil(value: string, today = todayIso()): number {
  return Math.round((fromIsoDate(value).getTime() - fromIsoDate(today).getTime()) / 86_400_000);
}

/** Current month as `YYYY-MM`. */
export function currentMonth(): string {
  return todayIso().slice(0, 7);
}

/** addMonths('2026-01', -1) → '2025-12'. */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** `YYYY-MM` → Date on the 1st of that month (for formatting, e.g. 'MMM y' → "Nov 2026"). */
export function monthToDate(month: string): Date {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1);
}

const MONTH_FORMATS = {
  long: new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }),
  short: new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }),
};

/**
 * '2026-11' → "November 2026" (long) or "Nov 2026" (short). One place for month labels (v13.4, ARCH-PLAN-005);
 * the formatters are created once.
 */
export function monthLabel(month: string, style: 'long' | 'short' = 'long'): string {
  return MONTH_FORMATS[style].format(monthToDate(month));
}

/** 1 → "1st", 22 → "22nd", 13 → "13th". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}

const dayText = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const dayYearText = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDay = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/** "Today, 29 Dec", "Sun 27 Dec", another year "27 Dec 2025". `weekday`: also then ("Thu 7 Jan 2027"). */
export function dayLabel(iso: string, weekday = false): string {
  const today = todayIso();
  const d = fromIsoDate(iso);
  if (iso === today) return `Today, ${shortDay.format(d)}`;
  if (iso === addDaysIso(today, -1)) return `Yesterday, ${shortDay.format(d)}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? dayText.format(d).replace(',', '') : `${weekday ? `${dayText.format(d).split(',')[0]} ` : ''}${dayYearText.format(d)}`;
}
