import { Card, CardBill, CardChoice, CardOnExpense } from '../models';
import { daysUntil, fromIsoDate, ordinal } from './date.utils';
import { inrExact } from './money';

/* The words for cards and their bills (v26.0, R122), the same on every page. Amounts come from `inrExact`, so the eye hides them. */

const near = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const far = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** "15 Jan"; with the year when it is more than half a year away. */
export const shortDate = (iso: string): string => (Math.abs(daysUntil(iso)) <= 183 ? near : far).format(fromIsoDate(iso));

export const billName = (closesOn: string): string => `Bill of ${shortDate(closesOn)}`;
export const expenseCount = (n: number): string => `${n} ${n === 1 ? 'expense' : 'expenses'}`;
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** "Everyday card" / "Ravi's card". */
export const cardName = (c: Pick<CardChoice | CardOnExpense, 'name' | 'owner'>): string => c.name ?? `${c.owner}’s card`;
/** "•• 4821". */
export const cardDigits = (c: Pick<CardChoice, 'last4'>): string => `•• ${c.last4}`;
/** "Everyday card •• 4821". */
export const cardLine = (c: Pick<CardChoice | CardOnExpense, 'name' | 'owner' | 'last4'>): string => `${cardName(c)} ${cardDigits(c)}`;

/** "Bill on the 15th, pay by the 5th". */
export const cardDays = (billDay: number, payDay: number): string => `Bill on the ${ordinal(billDay)}, pay by the ${ordinal(payDay)}`;
/** On the picture of a card, where the long one would be cut. */
export const cardDaysShort = (billDay: number, payDay: number): string => `Bill ${ordinal(billDay)}, pay by ${ordinal(payDay)}`;
/** A pay-by day up to the bill day falls in the month after it. */
export const payByText = (billDay: number, payDay: number): string => `${ordinal(payDay)}, ${payDay > billDay ? 'same' : 'next'} month`;

export interface CardChip {
  text: string;
  icon: string;
  level: 'late' | 'soon' | 'later' | 'paid';
}

/** The chip of an open bill: "2 days late" / "Due in 2 days, 22 Jan" / "Due 5 Feb"; `long`: "16 days left". */
export function dueChip(bill: CardBill, long = false): CardChip {
  if (bill.left <= 0) return { text: 'Paid', icon: 'check', level: 'paid' };
  const left = daysUntil(bill.dueOn);
  if (left < 0) return { text: `${days(-left)} late`, icon: 'warning', level: 'late' };
  const soon = left <= 7;
  const text = left === 0 ? 'Due today' : left === 1 ? 'Due tomorrow' : long ? `${left} days left` : soon ? `Due in ${left} days, ${shortDate(bill.dueOn)}` : `Due ${shortDate(bill.dueOn)}`;
  return { text, icon: soon ? 'notifications' : 'calendar_month', level: soon ? 'soon' : 'later' };
}

/** What became of an older bill (AC12). */
export function billResult(bill: CardBill): { text: string; bad: boolean } {
  if (bill.state === 'nothing') return { text: 'Nothing to pay', bad: false };
  if (bill.state === 'moved') return { text: `${inrExact(bill.left)} not paid, moved to ${shortDate(bill.movedTo!)}`, bad: true };
  if (bill.state === 'paid') {
    return bill.daysLate
      ? { text: `Paid ${days(bill.daysLate)} late, ${shortDate(bill.paidOn!)}`, bad: true }
      : { text: `Paid on time, ${shortDate(bill.paidOn!)}`, bad: false };
  }
  return { text: `${inrExact(bill.left)} left to pay`, bad: bill.state === 'late' };
}

/** What has to be paid first comes first; the others keep their order. */
export function byDue(cards: readonly Card[]): Card[] {
  const due = (c: Card) => (c.left > 0 ? c.bill!.dueOn : '9999');
  return [...cards].sort((a, b) => due(a).localeCompare(due(b)));
}
