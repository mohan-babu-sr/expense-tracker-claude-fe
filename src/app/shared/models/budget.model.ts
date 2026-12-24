import { UserRole } from './auth.model';
import { Category } from './category.model';

/** R8 AC3: ok < 80%, warning 80–100%, danger > 100%. */
export type BudgetLevel = 'ok' | 'warning' | 'danger';

/** One budget with this month's spending (design §2 "BudgetStatus"). */
export interface BudgetStatus {
  /** Budget id (use for DELETE /budgets/:id); 'overall' for the computed overall budget. */
  id: string;
  /** null = overall monthly budget (v3: sum of member limits, R15 AC3). */
  category: Category | null;
  budget: number;
  spent: number;
  percent: number;
  status: BudgetLevel;
}

/** One active member's monthly limit vs. their spending (design §10.2, R15 AC2). Nulls = no limit. */
export interface MemberBudget {
  user: { id: string; name: string; role: UserRole };
  /** With the month's transfers (v19.0, R98); 0 or less when they gave it all away. */
  limit: number | null;
  /** The limit the owner set, the same every month. */
  baseLimit: number | null;
  /** Got from (+) or gave to (−) each other member this month. */
  transfers: { user: { id: string; name: string }; amount: number }[];
  spent: number;
  /** limit − spent; negative = overspent. */
  balance: number | null;
  percent: number | null;
  status: BudgetLevel | null;
}

/** GET /budgets?month= */
export interface BudgetSummary {
  overall: BudgetStatus | null;
  members: MemberBudget[];
  items: BudgetStatus[];
  /** The month's transfers, newest first. */
  transfers: Transfer[];
}

/** Money one member gave another (v19.0, R98): moves the limit in the month of its date. */
export interface Transfer {
  id: string;
  from: { id: string; name: string };
  to: { id: string; name: string };
  amount: number;
  /** `YYYY-MM-DD`. */
  date: string;
  note?: string;
}

/** Body of POST / PUT /budgets/transfers; one of the two is the signed-in member. */
export interface TransferInput {
  fromId: string;
  toId: string;
  amount: number;
  date: string;
  note: string | null;
}

/** Body for PUT /budgets (upsert a category budget). */
export interface BudgetInput {
  categoryId: string;
  amount: number;
}

/** Response of PUT /budgets. */
export interface Budget {
  id: string;
  categoryId: string | null;
  amount: number;
  category?: Category | null;
}
