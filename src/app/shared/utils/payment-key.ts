import { CardChoice, CardOnExpense, PaymentMethod } from '../models';
import { shortDate } from './card-text';

/**
 * How it was paid, as one value for lists and menus (v26.0, R122 AC4, AC5): "UPI", "Card" (another card), "card:<id>", "" for none.
 */
export interface Paid {
  paymentMethod: PaymentMethod | null;
  cardId: string | null;
}

export const payKey = (method: PaymentMethod | null | undefined, cardId?: string | null): string => (method === 'Card' && cardId ? `card:${cardId}` : (method ?? ''));

export const readPayKey = (key: string): Paid =>
  key.startsWith('card:') ? { paymentMethod: 'Card', cardId: key.slice(5) } : { paymentMethod: (key || null) as PaymentMethod | null, cardId: null };

/** Which bill an expense of `date` lands on. `mine`: the expense is my own spending. */
export function billOf(card: CardChoice, date: string, mine = true): string {
  if (card.owner) return `Goes to ${card.owner}’s bill${mine ? ', still your expense' : ''}`;
  if (card.openFrom && date < card.openFrom) return 'Goes to a bill that is closed';
  return `Goes to the bill of ${shortDate(card.closesOn!)}`;
}

/** The cards to choose from, and the expense's own one when it can't be chosen any more (removed, not shared now). */
export const withOwn = (choices: readonly CardChoice[], own?: CardOnExpense | null): CardChoice[] =>
  !own || choices.some((c) => c.id === own.id) ? [...choices] : [...choices, { id: own.id, name: own.name, owner: own.owner, last4: own.last4, colour: own.colour, shade: own.shade, closesOn: null, openFrom: null }];
