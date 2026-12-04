import { monthToDate } from './date.utils';
import { inrExact as money } from './money';

/** An expense's money position: `date` = `YYYY-MM-DD`. */
export interface MoneyAt {
  date: string;
  amount: number;
}

/**
 * R31 (design §18.6): what changing an expense does to CLOSED months (any month before `currentMonth`).
 * `before` = the expense as it was (null when adding), `after` = as it will be (null when deleting).
 * Returns one sentence per closed month whose total changes, e.g.
 * "October is closed — its spending goes up by ₹500 and its savings down by ₹500."
 * The savings half is only said for months from the plan start (earlier months have no savings, R17 AC3).
 * Empty array → nothing to confirm (open month only, or nothing that moves money changed).
 */
export function closedMonthEffects(
  before: MoneyAt | null,
  after: MoneyAt | null,
  currentMonth: string,
  planStartMonth: string | null | undefined,
): string[] {
  const delta = new Map<string, number>();
  const add = (at: MoneyAt | null, sign: 1 | -1) => {
    if (!at) return;
    const month = at.date.slice(0, 7);
    delta.set(month, Math.round(((delta.get(month) ?? 0) + sign * at.amount) * 100) / 100);
  };
  add(before, -1);
  add(after, 1);

  const year = currentMonth.slice(0, 4);
  return [...delta.entries()]
    .filter(([month, d]) => month < currentMonth && d !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, d]) => {
      const name = new Intl.DateTimeFormat('en-IN', month.startsWith(year) ? { month: 'long' } : { month: 'long', year: 'numeric' })
        .format(monthToDate(month));
      const up = d > 0;
      const spending = `its spending goes ${up ? 'up' : 'down'} by ${money(Math.abs(d))}`;
      const savings = planStartMonth && month >= planStartMonth ? ` and its savings ${up ? 'down' : 'up'} by ${money(Math.abs(d))}` : '';
      return `${name} is closed — ${spending}${savings}.`;
    });
}
