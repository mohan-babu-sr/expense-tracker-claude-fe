import { CardOnExpense } from './card.model';
import { Category } from './category.model';
import { Expense, PaymentMethod } from './expense.model';

/** Must match the server enum (server/src/models/upcoming.model.ts). Labels: shared/constants/repeat-options. */
export type Repeat = 'none' | 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';

/** Days before the due date to remind the group; 0 = Off (R87 AC6). */
export type RemindDays = 0 | 1 | 3 | 7;

/** A planned big payment / event as returned by the API (design §9.1, R14). */
export interface Upcoming {
  id: string;
  title: string;
  categoryId: string;
  category: Category | null;
  /** Estimated amount. */
  amount: number;
  /** Calendar date `YYYY-MM-DD`. */
  dueDate: string;
  repeat: Repeat;
  note?: string;
  /** ISO timestamp when marked done; null = open. */
  doneAt: string | null;
  /** Missing on items marked done before v18.1. */
  outcome?: UpcomingOutcome;
  /** The amount that was really paid, when it was added to Expenses or differs from Plan › Regular. */
  paidAmount?: number;
  /** R87 AC6: 0 = Off; missing from an older server = 3. */
  remindDays?: RemindDays;
  /**
   * Open ones: the same bill in Plan › Regular that month (R89 AC11); `canTick` false = that month hasn't started. v19.7 (R105 AC5; missing
   * from an older server): the amount planned for `month`, and whether it is marked paid already.
   */
  regular?: { name: string; canTick: boolean; month?: string; amount?: number; paid?: boolean } | null;
  /** Done ones that I marked done a moment ago: Undo works until then (R90 AC1). */
  undoUntil?: string;
  /** v26.2 (R126): added to Expenses by itself on the due date. `card`: only when I may know which one. */
  auto?: { userId: string; userName: string; method: PaymentMethod | null; card: CardOnExpense | null } | null;
  /** Undone: by hand this time. */
  autoPaused?: boolean;
  /** Not added this morning, and why; `name` = whose salary is missing. */
  autoWait?: { why: 'salary' | 'similar'; name?: string; amount?: number };
  /** Marked done by itself; then also when the next one is due and, for its payer, the expense. */
  byItself?: boolean;
  nextDue?: string;
  expenseId?: string;
  createdAt: string;
  updatedAt: string;
}

/** What happened when it was marked done (R87 AC2, AC7). `regular` = it is in Plan › Regular already (R89 AC11). */
export type UpcomingOutcome = 'added' | 'not_counted' | 'not_added' | 'skipped' | 'regular';

/** Body of POST /upcoming/:id/done; `expense` for `added` and `not_counted`. */
export interface UpcomingDoneInput {
  outcome: UpcomingOutcome;
  /** `regular` only: what was really paid (R105 AC5). */
  regularAmount?: number;
  expense?: { amount: number; date: string; userId: string; allowDuplicate?: boolean };
}

/** Body for POST / PUT /upcoming. */
export interface UpcomingInput {
  title: string;
  categoryId: string;
  amount: number;
  dueDate: string;
  repeat: Repeat;
  remindDays: RemindDays;
  note: string | null;
  /** null = off. */
  auto: { userId: string; method: PaymentMethod | null; cardId: string | null } | null;
}

/** Response of POST /upcoming/:id/done — `next` is the new occurrence of a repeating item (R14 AC5). */
export interface UpcomingDoneResult {
  done: Upcoming;
  next: Upcoming | null;
  /** The expense that was added (R87 AC3). */
  expense: Expense | null;
}
