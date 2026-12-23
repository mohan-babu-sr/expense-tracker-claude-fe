/**
 * Days and times of a history list in India time, as every time in the app — Admin › Activity (v17.8) and the
 * Notifications list (v17.9, R84 AC3).
 */
const IST = 'Asia/Kolkata';
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true });
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short' });
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' });

/** "11:52 am". */
export const timeOf = (iso: string): string => timeFmt.format(new Date(iso)).replace(/\s/g, ' ');

/** "2026-12-21" in India time — the day a row belongs to. */
export const dayKey = (d: Date | string): string => keyFmt.format(new Date(d));

/** "Today" / "Yesterday" / "Tomorrow" / "Sun 20 Dec" (no comma: "Sun, 20 Dec" in some engines). */
export function dayLabel(iso: string, now = new Date()): string {
  const key = dayKey(iso);
  const day = 864e5;
  if (key === dayKey(now)) return 'Today';
  if (key === dayKey(new Date(now.getTime() - day))) return 'Yesterday';
  if (key === dayKey(new Date(now.getTime() + day))) return 'Tomorrow';
  return dayFmt.format(new Date(iso)).replace(',', '');
}
