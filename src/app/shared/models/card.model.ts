import { RemindDays } from './upcoming.model';

/** Credit cards (v26.0, R122, design §81). Everything about a bill reaches only the card's owner; the server decides that. */

/** v26.2 (R128): a ready name or `#rrggbb` (shared/utils/card-colours.ts). An answer kept from before v26.2 has only `colour`. */
interface Coloured<T = string> {
  shade?: T;
  colour: T;
}

/** Body of PUT /cards/:id. Only the last 4 digits, never the full number. */
export interface CardInput {
  name: string;
  last4: string;
  shade: string;
  billDay: number;
  payDay: number;
  remindDays: RemindDays;
  shared: boolean;
}

/** POST /cards: `toPay` = what is left on the last bill. */
export interface NewCardInput extends CardInput {
  toPay: number;
}

export interface CardFields extends Omit<CardInput, 'shade'>, Coloured {
  id: string;
  /** `YYYY-MM-DD`; null = in use. */
  removedOn: string | null;
}

export interface CardPayment {
  id: string;
  date: string;
  amount: number;
}

/** paid / open / late: the newest bill. moved: an older one, not fully paid. nothing: there was nothing to pay. */
export type BillState = 'paid' | 'open' | 'late' | 'moved' | 'nothing';

export interface CardBill {
  id: string;
  from: string;
  closesOn: string;
  dueOn: string;
  /** Only the "To pay now" of a new card. */
  opening: boolean;
  count: number;
  spent: number;
  /** Left from the bill before; minus = paid too much. With a typed amount it is inside `bank`. */
  carry: number;
  carryFrom: string | null;
  bank: number | null;
  notInApp: number;
  /** Came back from older bills after the bank's amount was typed. */
  movedLater: number;
  total: number;
  paid: number;
  left: number;
  state: BillState;
  paidOn: string | null;
  daysLate: number;
  movedTo: string | null;
  payments: CardPayment[];
}

/** The bill that is still open for spending. */
export interface CardNext {
  from: string;
  closesOn: string;
  dueOn: string;
  count: number;
  soFar: number;
}

/** A card of mine, in the list. */
export interface Card extends CardFields {
  bill: CardBill | null;
  next: CardNext;
  /** Left on the newest bill. */
  left: number;
  /** Everything not paid yet, spending not billed yet included. */
  owed: number;
}

/** A row of the next bill: an expense, or a refund of one from an older bill. */
export interface CardRow {
  id: string;
  kind: 'expense' | 'refund';
  merchant: string | null;
  category: { name: string; icon: string; color: string } | null;
  user: { id: string; name: string } | null;
  date: string;
  amount: number;
  full: number;
  refund: { amount: number; date: string } | null;
}

/** GET /cards/:id, and the answer of every change. */
export interface CardDetails extends Card {
  history: CardBill[];
  /** Payments can't be older. */
  firstPayment: string | null;
  rows: CardRow[];
}

/** Somebody else's card I may pay with. */
export interface SharedCard {
  id: string;
  owner: string;
  last4: string;
}

export interface CardList {
  mine: Card[];
  shared: SharedCard[];
  removed: number;
}

/** "Which card?": mine has a name, colour and closing day; somebody else's its owner. */
export interface CardChoice extends Coloured<string | null> {
  id: string;
  name: string | null;
  owner: string | null;
  last4: string;
  /** Mine only: the open bill closes on this day and began on `openFrom`. */
  closesOn: string | null;
  openFrom: string | null;
}

/** On an expense; null when I may not know which card it was. */
export interface CardOnExpense extends Coloured<string | null> {
  id: string;
  name: string | null;
  owner: string | null;
  last4: string;
  removed: boolean;
}

/** GET /cards/due: my open bills, for Upcoming. */
export interface CardDue extends Coloured {
  id: string;
  name: string;
  last4: string;
  dueOn: string;
  left: number;
  paid: number;
}

/** What is open on a card of mine, spending not billed yet included. */
export interface UnpaidCard extends Coloured {
  id: string;
  name: string;
  left: number;
}

/** GET /cards/:id/dates: the next bill with other days. */
export interface CardDates {
  from: string;
  closesOn: string;
  dueOn: string;
  days: number;
  before: string;
  lastClosed: string;
}

/** The same bill, already in Upcoming or Plan › Regular. */
export interface SameBill {
  upcoming: { id: string; title: string }[];
  regular: { id: string; title: string }[];
}

/** Before leaving the group or deleting the account: cards that still have something to pay. */
export interface UnpaidCard extends Coloured {
  id: string;
  name: string;
  left: number;
}
