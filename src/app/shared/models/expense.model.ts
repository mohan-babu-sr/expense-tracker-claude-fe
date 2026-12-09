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
export interface Expense {
  id: string;
  amount: number;
  categoryId: string;
  /** Populated category (may be null only in edge cases). */
  category: Category | null;
  /** Calendar date `YYYY-MM-DD`. */
  date: string;
  merchant?: string;
  note?: string;
  paymentMethod?: PaymentMethod;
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
  /** POST only (R30): "Add anyway" after the possible-duplicate warning. */
  allowDuplicate?: boolean;
}

/** 409 `POSSIBLE_DUPLICATE` body's `match` (R30, design §18.5). */
/** GET /expenses/hints (R33 AC1–AC2): what the Add form may fill in. */
export interface ExpenseHints {
  /** Category of the group's latest expense with that merchant. */
  categoryId: string | null;
  /** My latest payment method. */
  paymentMethod: PaymentMethod | null;
}

export interface DuplicateMatch {
  userName: string;
  amount: number;
  merchant: string | null;
  categoryName: string | null;
  /** ISO timestamp the earlier expense was added. */
  createdAt: string | null;
}
