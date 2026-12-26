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
  /** v19.6 (R104 AC3): the next month's amount, when `budget` is only for this month; null = none after this month. */
  normal: number | null;
  spent: number;
  percent: number;
  status: BudgetLevel;
}

/** One member's monthly limit vs. their spending (design §10.2, R15 AC2). Nulls = no limit. */
export interface MemberBudget {
  user: { id: string; name: string; role: UserRole };
  /** With the month's transfers (v19.0, R98); 0 or less when they gave it all away. */
  limit: number | null;
  /** The limit the owner set for this month. */
  baseLimit: number | null;
  /** v19.6 (R104 AC3): the next month's, when `baseLimit` is only for this month. */
  normal: number | null;
  /** v19.6 (R104 AC5): no longer in the group, but had a limit in this month. `on` = the day they left (YYYY-MM-DD). */
  left?: { on: string | null };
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
  /** Everything counted this month, also in categories without a budget (R112 AC7). Missing from a server before v20.4. */
  totalSpent?: number;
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
  /** v19.8 (R106 AC8): neither of them is active in the group any more → the owner may delete it. */
  bothLeft?: boolean;
}

/** Body of POST / PUT /budgets/transfers; one of the two is the signed-in member. */
export interface TransferInput {
  fromId: string;
  toId: string;
  amount: number;
  date: string;
  note: string | null;
}

/** v19.6 (R104 AC1): `on` = the month and every later one; `only` = that month. */
export type LimitMonths = 'on' | 'only';

/** Body for PUT /budgets: set or change a category budget; amount null = no budget. */
export interface BudgetInput {
  categoryId: string;
  amount: number | null;
  /** `YYYY-MM`. */
  month: string;
  months: LimitMonths;
}

/** Response of PUT /budgets; null when the budget was removed. */
export interface Budget {
  id: string;
  categoryId: string | null;
  amount: number;
  category?: Category | null;
}
