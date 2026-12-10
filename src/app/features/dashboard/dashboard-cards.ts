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

export const DASHBOARD_CARDS: readonly DashboardCard[] = [
  { id: 'balance', label: 'My balance', icon: 'account_balance_wallet', half: null },
  { id: 'insights', label: 'Insights', icon: 'lightbulb', half: null }, // v14.1 T188 (R49)
  { id: 'setup', label: 'Get started', icon: 'checklist', half: null }, // v14.1 T190 (R52)
  { id: 'recap', label: 'Month recap', icon: 'calendar_month', half: null },
  { id: 'comingUp', label: 'Coming up', icon: 'event_upcoming', half: null },
  { id: 'running', label: 'This month vs last', icon: 'show_chart', half: null }, // v14.1 T189 (R50)
  { id: 'category', label: 'Spending by category', icon: 'donut_large', half: 'laptop' },
  { id: 'trend', label: 'Last 6 months', icon: 'bar_chart', half: 'laptop' },
  { id: 'calendar', label: 'Daily calendar', icon: 'calendar_view_month', half: 'tablet' },
  { id: 'recent', label: 'Recent expenses', icon: 'receipt_long', half: 'tablet' },
];

export const DEFAULT_ORDER: readonly string[] = DASHBOARD_CARDS.map((c) => c.id);
const CARD_BY_ID = new Map(DASHBOARD_CARDS.map((c) => [c.id, c]));
export const cardById = (id: string): DashboardCard | undefined => CARD_BY_ID.get(id);

/**
 * A stored order → a complete one (R51 AC4): ids no longer in the registry are dropped, and each missing id is put
 * right after the card that comes before it in the default order (or first, if none of those are there).
 */
export function resolveOrder(stored: readonly string[] | null | undefined): string[] {
  if (!stored?.length) return [...DEFAULT_ORDER];
  const order = [...new Set(stored.filter((id) => CARD_BY_ID.has(id)))];
  DEFAULT_ORDER.forEach((id, i) => {
    if (order.includes(id)) return;
    const before = DEFAULT_ORDER.slice(0, i).reverse().find((b) => order.includes(b));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  });
  return order;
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
