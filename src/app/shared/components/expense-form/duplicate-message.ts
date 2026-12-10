import { DuplicateMatch } from '../../models';
import { InrCurrencyPipe } from '../../pipes/inr-currency.pipe';
import { toIsoDate } from '../../utils/date.utils';

/**
 * "Priya added ₹1,200.00 · Swiggy today at 10:42 am." (R30 AC2) — the merchant, or the category when there's
 * none; "today" / "yesterday" / "3 Dec" from the user's local date.
 */
export function duplicateMessage(m: DuplicateMatch, now = new Date()): string {
  const what = [new InrCurrencyPipe().transform(m.amount), m.merchant || m.categoryName].filter(Boolean).join(' · ');
  if (!m.createdAt) return `${m.userName} already added ${what}.`;
  const at = new Date(m.createdAt);
  const dayKey = (d: Date) => toIsoDate(d);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day =
    dayKey(at) === dayKey(now)
      ? 'today'
      : dayKey(at) === dayKey(yesterday)
        ? 'yesterday'
        : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(at);
  const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(at);
  return `${m.userName} added ${what} ${day} at ${time}.`;
}
