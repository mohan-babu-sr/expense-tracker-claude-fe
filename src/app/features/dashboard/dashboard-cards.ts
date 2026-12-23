/**
 * v14.1 (R51, design §25.6): every dashboard card below the hero, in its default order. The hero is not here —
 * it is always first; banners are not cards and are always shown (R51 AC4).
 *
 * `half` = from which width the card may share a row with its neighbour (null = always full width). Two half
 * cards next to each other in the resolved order share a row from the WIDER of their two breakpoints; a half
 * card without a half neighbour takes the full row (see `pairCards`).
 * A card added in a later version only needs an entry here: stored layouts get it at its default place.
 */
export type CardHalf = 'tablet' | 'laptop' | null;

export interface DashboardCard {
  id: string;
  label: string;
  icon: string;
  half: CardHalf;
}

// v17.0 (R75 AC7, design §35.1): Get started before Insights; "This month vs last", "Last 6 months" and "Daily
// calendar" became one Trends card (tabs); the category card is "By category" (sorted bars, no donut).
// v17.9 (R84 AC7): Month recap and Coming up are gone — the Notifications list (bell) has them; saved layouts drop them.
export const DASHBOARD_CARDS: readonly DashboardCard[] = [
  { id: 'balance', label: 'My balance', icon: 'account_balance_wallet', half: null },
  { id: 'setup', label: 'Get started', icon: 'checklist', half: null }, // v14.1 T190 (R52)
  { id: 'insights', label: 'Insights', icon: 'lightbulb', half: null }, // v14.1 T188 (R49)
  { id: 'category', label: 'By category', icon: 'bar_chart', half: 'laptop' },
  { id: 'trends', label: 'Trends', icon: 'show_chart', half: null },
  { id: 'recent', label: 'Recent expenses', icon: 'receipt_long', half: 'tablet' },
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
  /** Shares its row from this width; null = full row. */
  half: CardHalf;
}

/** Pairs neighbouring half cards (in order) so a lone half card never leaves an empty half row. */
export function pairCards(ids: readonly string[]): CardCell[] {
  const cells: CardCell[] = ids.map((id) => ({ id, half: null }));
  for (let i = 0; i < cells.length - 1; i++) {
    const a = cardById(cells[i].id)?.half;
    const b = cardById(cells[i + 1].id)?.half;
    if (!a || !b) continue;
    const half: CardHalf = a === 'laptop' || b === 'laptop' ? 'laptop' : 'tablet';
    cells[i].half = cells[i + 1].half = half;
    i++; // the next card is taken
  }
  return cells;
}
