import { addDaysIso, fromIsoDate } from '../../../shared/utils/date.utils';

/** R55 AC3: which days of the range get a row. */
export type RepeatMode = 'every' | 'weekdays' | 'weekends' | 'pick';

/** Every `YYYY-MM-DD` from `from` to `to` (inclusive), oldest first. Empty when `to` is before `from`. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 366; d = addDaysIso(d, 1)) days.push(d);
  return days;
}

/**
 * Repeat… (R55 AC3, design §25.8): the dates that get a row. Weekdays = Monday–Friday; `picked` is only used for
 * "Pick days". The caller caps the result so the page never holds more than 100 rows.
 */
export function repeatDates(from: string, to: string, mode: RepeatMode, picked: ReadonlySet<string> = new Set()): string[] {
  return daysBetween(from, to).filter((d) => {
    const day = fromIsoDate(d).getDay(); // 0 = Sunday
    switch (mode) {
      case 'weekdays':
        return day >= 1 && day <= 5;
      case 'weekends':
        return day === 0 || day === 6;
      case 'pick':
        return picked.has(d);
      default:
        return true;
    }
  });
}
