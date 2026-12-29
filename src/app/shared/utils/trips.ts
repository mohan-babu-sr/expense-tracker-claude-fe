import { Trip } from '../models';
import { currentMonth, daysUntil, fromIsoDate, todayIso } from './date.utils';

/* Words about a trip's days (v22.0, R114, design §73.7). */

export type TripPhase = 'before' | 'during' | 'after';
type Days = Pick<Trip, 'from' | 'to'>;

export function tripPhase({ from, to }: Days, today = todayIso()): TripPhase {
  return today < from ? 'before' : today > to ? 'after' : 'during';
}

/** Days from `from` to `to`, both counted. */
export const tripLength = ({ from, to }: Days): number => daysUntil(to, from) + 1;

/** "26 – 31 Dec", "28 Dec – 3 Jan", "26 Dec"; the year only when it isn't this one's. */
export function tripDates({ from, to }: Days): string {
  const thisYear = currentMonth().slice(0, 4);
  const year = from.slice(0, 4) !== thisYear || to.slice(0, 4) !== thisYear;
  const day = (iso: string, withYear: boolean) =>
    new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }) }).format(fromIsoDate(iso));
  if (from === to) return day(from, year);
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : day(from, from.slice(0, 4) !== to.slice(0, 4));
  return `${start} – ${day(to, year)}`;
}

/** "day 3 of 6", "starts in 5 days", "finished". */
export function tripWhen(trip: Days, today = todayIso()): string {
  const phase = tripPhase(trip, today);
  if (phase === 'after') return 'finished';
  if (phase === 'during') return tripLength(trip) === 1 ? 'today' : `day ${daysUntil(today, trip.from) + 1} of ${tripLength(trip)}`;
  const days = daysUntil(trip.from, today);
  return days === 1 ? 'starts tomorrow' : `starts in ${days} days`;
}
