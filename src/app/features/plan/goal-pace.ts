import { currentMonth } from '../../shared/utils/date.utils';

/** Months from `a` to `b` (both `YYYY-MM`). */
export function monthsFrom(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

/** What to save each month, this one included, to have `target` in time (R37 AC2); null = no month, passed, or already there. */
export function savePerMonth(target: number, overall: number, month: string | null): number | null {
  const left = month ? monthsFrom(currentMonth(), month) + 1 : 0;
  const missing = target - Math.max(0, overall);
  return left > 0 && missing > 0 ? Math.ceil(missing / left) : null;
}
