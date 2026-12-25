import { monthToDate } from './date.utils';
import { inrExact as money } from './money';

/** An expense's money position: `date` = `YYYY-MM-DD`. */
export interface MoneyAt {
  date: string;
  amount: number;
  /** v13.3 (R31 × R42): false = in the not-counted category → moves no spending or savings. Default true. */
  counted?: boolean;
}

/** "October" (this year) / "October 2025". */
export function closedMonthName(month: string, currentMonth: string): string {
  const opts: Intl.DateTimeFormatOptions = month.startsWith(currentMonth.slice(0, 4)) ? { month: 'long' } : { month: 'long', year: 'numeric' };
  return new Intl.DateTimeFormat('en-IN', opts).format(monthToDate(month));
}

/**
 * R31 v13.3 (owner Q9): a salary or regular amount edited in a CLOSED month changes its savings — one sentence to
 * confirm, e.g. "October is closed — its savings go up by ₹5,000." null = open month or nothing changes.
 */
export function closedMonthSavingsEffect(month: string, savingsDelta: number, currentMonth: string): string | null {
  const d = Math.round(savingsDelta * 100) / 100;
  if (month >= currentMonth || d === 0) return null;
  return `${closedMonthName(month, currentMonth)} is closed — its savings go ${d > 0 ? 'up' : 'down'} by ${money(Math.abs(d))}.`;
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
    if (!at || at.counted === false) return;
    const month = at.date.slice(0, 7);
    delta.set(month, Math.round(((delta.get(month) ?? 0) + sign * at.amount) * 100) / 100);
  };
  add(before, -1);
  add(after, 1);

  return [...delta.entries()]
    .filter(([month, d]) => month < currentMonth && d !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, d]) => {
      const name = closedMonthName(month, currentMonth);
      const up = d > 0;
      const spending = `its spending goes ${up ? 'up' : 'down'} by ${money(Math.abs(d))}`;
      const savings = planStartMonth && month >= planStartMonth ? ` and its savings ${up ? 'down' : 'up'} by ${money(Math.abs(d))}` : '';
      return `${name} is closed — ${spending}${savings}.`;
    });
}

/**
 * R58 AC4 (v14.3): the server's per-month effects of a change to many expenses (`POST /expenses/bulk` dryRun), in the
 * same words as R31: "October is closed — its spending goes down by ₹1,800 and its savings up by ₹1,800."
 */
export function closedMonthLines(effects: readonly { month: string; spendingDelta: number; savingsDelta: number }[], currentMonth: string): string[] {
  return effects
    .filter((e) => e.spendingDelta !== 0)
    .map((e) => {
      const up = e.spendingDelta > 0;
      const amount = money(Math.abs(e.spendingDelta));
      const savings = e.savingsDelta !== 0 ? ` and its savings ${up ? 'down' : 'up'} by ${amount}` : '';
      return `${closedMonthName(e.month, currentMonth)} is closed — its spending goes ${up ? 'up' : 'down'} by ${amount}${savings}.`;
    });
}

type TransferAt = { date: string; amount: number } & ({ fromId: string; toId: string } | { from: { id: string }; to: { id: string } });

/**
 * R98 AC8: what recording, changing or deleting a transfer does to the limits of CLOSED months, one sentence per month:
 * "November is closed — your limit goes up by ₹3,000 and Asha's down by ₹3,000." Empty = nothing to confirm.
 */
export function closedMonthTransferEffect(
  before: TransferAt | null,
  after: TransferAt | null,
  currentMonth: string,
  nameOf: (id: string) => string,
): string[] {
  const months = new Map<string, Map<string, number>>();
  const add = (t: TransferAt | null, sign: 1 | -1) => {
    if (!t) return;
    const [from, to] = 'from' in t ? [t.from.id, t.to.id] : [t.fromId, t.toId];
    const month = t.date.slice(0, 7);
    const people = months.get(month) ?? new Map<string, number>();
    people.set(to, (people.get(to) ?? 0) + sign * t.amount);
    people.set(from, (people.get(from) ?? 0) - sign * t.amount);
    months.set(month, people);
  };
  add(before, -1);
  add(after, 1);
  return [...months.entries()]
    .filter(([month]) => month < currentMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([month, people]) => {
      const parts = [...people.entries()]
        .map(([id, d]) => ({ id, d: Math.round(d * 100) / 100 }))
        .filter(({ d }) => d !== 0)
        .sort((a, b) => b.d - a.d)
        .map(({ id, d }, i) => {
          const name = nameOf(id);
          return `${name === 'you' ? (i ? 'yours' : 'your') : `${name}'s`}${i ? '' : ' limit goes'} ${d > 0 ? 'up' : 'down'} by ${money(Math.abs(d))}`;
        });
      return parts.length ? [`${closedMonthName(month, currentMonth)} is closed — ${parts.join(' and ')}.`] : [];
    });
}
