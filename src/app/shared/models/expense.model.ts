import { CardOnExpense } from './card.model';
import { Category } from './category.model';

/** Must match the server enum (server/src/models/expense.model.ts). */
export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'NetBanking' | 'Other';

/** Who spent it, as populated by the API (R13 AC9): just the member's id + name. */
export interface ExpenseUser {
  id: string;
  name: string;
  /** Still an active member of this group (R23 AC5 v13.4). Sent by the server on expenses. */
  active?: boolean;
}

/** Expense as returned by the API (design §1, R1–R4). */
/** Money that came back (v26.0, R123). */
export interface ExpenseRefund {
  amount: number;
  date: string;
}

export interface Expense {
  id: string;
  /** What counts: the price less a refund. The full price is `fullPrice(expense)`. */
  amount: number;
  refund?: ExpenseRefund | null;
  /** v26.0 (R122): null when I may not know which card it was. */
  card?: CardOnExpense | null;
  categoryId: string;
  /** Populated category (may be null only in edge cases). */
  category: Category | null;
  /** Calendar date `YYYY-MM-DD`. */
  date: string;
  merchant?: string;
  note?: string;
  paymentMethod?: PaymentMethod;
  /** v22.0 (R114): names come from LabelService. */
  labelIds?: string[];
  /** Member who spent it (R13 AC9). */
  userId: string;
  /** Populated member; null only if that account was deleted. */
  user: ExpenseUser | null;
  createdAt: string;
  updatedAt: string;
}

/** Body for POST/PUT /expenses. Empty optional fields may be sent as null. */
export interface ExpenseInput {
  amount: number;
  categoryId: string;
  date: string;
  merchant?: string | null;
  note?: string | null;
  paymentMethod?: PaymentMethod | null;
  /** Must be an active member of the group; missing → the signed-in user (server). */
  userId: string;
  /** v26.0 (R122): null = another card; left out = stays. */
  cardId?: string | null;
  /** v22.0 (R114 AC15): left out = the expense's labels stay as they are. */
  labelIds?: string[];
  /** POST only (R30): "Add anyway" after the possible-duplicate warning. */
  allowDuplicate?: boolean;
}

/** GET /expenses/hints (R33 AC1–AC2): what the Add form may fill in. */
/** v23.0 (R115 AC8): a shop used before and the category of its latest expense. */
export interface ShopSuggestion {
  name: string;
  categoryId: string;
}

export interface ExpenseHints {
  /** Category of the group's latest expense with that merchant. */
  categoryId: string | null;
  /** My latest payment method. */
  paymentMethod: PaymentMethod | null;
  /** v26.0 (R122 AC4): the card of my latest expense, while I may still use it. */
  cardId?: string | null;
  /** v14.2 (R54 AC1): my most used categories, last 60 days, most used first (≤ 8). */
  recentCategoryIds: string[];
}

export interface DuplicateMatch {
  userName: string;
  amount: number;
  merchant: string | null;
  categoryName: string | null;
  /** ISO timestamp the earlier expense was added. */
  createdAt: string | null;
}

/** POST /expenses/batch body — Add several (R55 AC6). */
export interface ExpenseBatchInput {
  rows: ExpenseInput[];
  /** "Add all anyway" after the possible-duplicate list. */
  allowDuplicates?: boolean;
  /** Row indexes to leave out ("Skip these"). */
  skip?: number[];
}

export interface ExpenseBatchResult {
  ids: string[];
  /** For Undo; null when every row was skipped. */
  batchId: string | null;
}

/** 400 from the batch: one entry per wrong field of a row. */
export interface BatchRowError {
  index: number;
  field: string;
  message: string;
}

/** 409 SALARY_REQUIRED from the batch: every member + month still without a salary. */
export interface MissingSalary {
  userId: string;
  name: string;
  month: string;
}

/** 409 POSSIBLE_DUPLICATES from the batch: the row, and what it looks like (`match.row` = an earlier row). */
export interface BatchDuplicate {
  index: number;
  match: DuplicateMatch & { row?: number };
}

// ---- v14.3 (R58, design §25.11): Select many ----------------------------------------------------------------------

/** What a change sets on every selected expense (one or more); paymentMethod null = none. */
export interface ExpenseBulkFields {
  categoryId?: string;
  paymentMethod?: PaymentMethod | null;
  /** v26.0: goes with paymentMethod Card. */
  cardId?: string | null;
  date?: string;
}

/** POST /expenses/bulk: `ids` + `changes`, or `items` (Undo of a change); `dryRun` = only say what it would do. */
export interface ExpenseBulkInput {
  action: 'update' | 'delete' | 'restore';
  ids?: string[];
  changes?: ExpenseBulkFields;
  items?: { id: string; fields: ExpenseBulkFields }[];
  dryRun?: boolean;
}

/** A closed month (R31) the change would move: spending up / down, savings the other way (from the plan start). */
export interface ClosedMonthEffect {
  month: string;
  spendingDelta: number;
  savingsDelta: number;
}

export interface ExpenseBulkResult {
  count: number;
  /** dryRun only. */
  closedMonths?: ClosedMonthEffect[];
  /** update only: the earlier values — send back as `items` to Undo. */
  before?: { id: string; fields: ExpenseBulkFields }[];
}
