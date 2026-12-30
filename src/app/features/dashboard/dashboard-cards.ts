import type { NavMode } from '../../core/services/layout.service';

/**
 * v14.1 (R51), redrawn in v23.3 (R118 AC9, design §77.2): the cards below the top card, in their usual order. The top card is not
 * here: it is always first; the salary banner and the over-budget strip are not cards and always show (R51 AC4).
 * A card added in a later version only needs an entry here: stored layouts get it at its default place.
 */
export interface DashboardCard {
  id: string;
  label: string;
  icon: string;
}

// The ids are older than the names: saved layouts keep working. Insights went to Notifications in v23.3.
export const DASHBOARD_CARDS: readonly DashboardCard[] = [
  { id: 'balance', label: 'My limit', icon: 'account_balance_wallet' },
  { id: 'setup', label: 'Get started', icon: 'checklist' },
  { id: 'category', label: 'Spent by category and member', icon: 'bar_chart' },
  { id: 'trends', label: 'Trend', icon: 'show_chart' },
  { id: 'recent', label: 'Recent expenses', icon: 'receipt_long' },
];

/** v17.0 (R75 AC7): ids saved by older versions → the card that replaced them. */
const LEGACY: Readonly<Record<string, string>> = { running: 'trends', trend: 'trends', calendar: 'trends' };
const LEGACY_IDS = Object.keys(LEGACY);

export const DEFAULT_ORDER: readonly string[] = DASHBOARD_CARDS.map((c) => c.id);
const CARD_BY_ID = new Map(DASHBOARD_CARDS.map((c) => [c.id, c]));
export const cardById = (id: string): DashboardCard | undefined => CARD_BY_ID.get(id);

/**
 * A stored order → a complete one (R51 AC4): ids no longer in the registry are dropped, and each missing id is put
 * right after the card that comes before it in the default order (or first, if none of those are there).
 */
export function resolveOrder(stored: readonly string[] | null | undefined): string[] {
  if (!stored?.length) return [...DEFAULT_ORDER];
  // Old ids first become their new card, so Trends takes the place of the first of the three old charts.
  const order = [...new Set(stored.map((id) => LEGACY[id] ?? id).filter((id) => CARD_BY_ID.has(id)))];
  DEFAULT_ORDER.forEach((id, i) => {
    if (order.includes(id)) return;
    const before = DEFAULT_ORDER.slice(0, i).reverse().find((b) => order.includes(b));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  });
  return order;
}

/**
 * A stored hidden list → today's ids (R75 AC7): an old chart id hides Trends only when all three were hidden, so a
 * person who hid one of them does not lose the other two.
 */
export function resolveHidden(stored: readonly string[]): string[] {
  const hidden = stored.filter((id) => CARD_BY_ID.has(id)); // v17.9: removed cards go too
  if (LEGACY_IDS.every((id) => stored.includes(id)) && !hidden.includes('trends')) hidden.push('trends');
  return hidden;
}

export interface CardCell {
  id: string;
  /** On the side nav's width, in twelfths: beside the top card 5, else the row shared equally; Get started the whole row. */
  width: 'five' | 'third' | 'half' | 'full';
  /** On two columns: the last card, when it would be alone in its row. */
  wide: boolean;
}

/**
 * The cards with their widths. Get started takes a whole row, so it goes where it breaks none: after the top card on two columns,
 * after the top row on twelve. The phone has one column and keeps the person's own order.
 */
export function layOut(ids: readonly string[], nav: NavMode): CardCell[] {
  const cards = ids.filter((id) => id !== 'setup');
  const rest = cards.length - 1;
  const share = rest === 1 ? 'full' : rest === 2 ? 'half' : 'third';
  const cells: CardCell[] = cards.map((id, i) => ({ id, width: i ? share : 'five', wide: i === rest && cards.length % 2 === 1 }));
  if (ids.includes('setup')) cells.splice(nav === 'bar' ? ids.indexOf('setup') : nav === 'rail' ? 0 : 1, 0, { id: 'setup', width: 'full', wide: true });
  return cells;
}
