import { BudgetStatus, MemberBudget } from './budget.model';
import { Category } from './category.model';
import { Expense } from './expense.model';
import { DashboardPlan } from './plan.model';
import { Upcoming } from './upcoming.model';

export interface CategoryAmount {
  category: Category | null;
  amount: number;
}

/** R36 AC3: one member's spending in one category for the month (design §19.5). */
export interface CategoryMemberAmount {
  categoryId: string;
  userId: string;
  amount: number;
}

export interface MonthAmount {
  /** `YYYY-MM` */
  month: string;
  amount: number;
}

/** GET /api/dashboard/recap — a finished month in four short pages (v25.0, R121 AC11–AC14, design §80.5; R32, R84 AC7). No salaries. */
export interface MonthRecap {
  /** `YYYY-MM` — the month that ended. */
  month: string;
  spent: number;
  /** Actual savings; negative = short; null before the plan start. */
  saved: number | null;
  /** e.g. "Food budget", "Group limits". */
  overBudget: string[];
  /** Member names whose balance ended below zero. */
  overMembers: string[];
  /** v23.2 (R117 AC1): the month had a budget or a limit. */
  hadLimits: boolean;
  /** R42 AC9 (v12): spending in the not-counted category that month; null when none. */
  notCounted: { amount: number; categoryName: string } | null;
  /** The month before; 0 = no expenses then. */
  prevSpent: number;
  prevSaved: number | null;
  /** All members' limits together; null without limits. */
  limits: { total: number; left: number } | null;
  /** The five biggest. */
  categories: CategoryAmount[];
  biggestChange: { name: string; now: number; before: number } | null;
  members: { id: string | null; name: string; spent: number; limit: number | null; left: number | null }[];
  /** The month that has just ended; only then `goal` and `idea`. */
  isLatest: boolean;
  goal: { name: string; target: number; saved: number } | null;
  idea: RecapIdea | null;
}

/** One useful next step (R121 AC13). */
export type RecapIdea = { kind: 'budgets' } | { kind: 'budget'; category: { id: string; name: string }; amount: number } | { kind: 'goal' };

export interface Dashboard {
  month: string;
  totalSpent: number;
  count: number;
  avgPerDay: number;
  topCategory: CategoryAmount | null;
  /** null when the previous month had no spending. */
  changeVsPrevPct: number | null;
  /**
   * What `changeVsPrevPct` compares with (R7 AC1 v10): the previous month, either days 1…`toDay`
   * (current month — like with like) or the whole month (`toDay` null, finished months).
   */
  compareTo: { month: string; toDay: number | null };
  /** Doughnut chart, largest first. */
  byCategory: CategoryAmount[];
  /** "By member" split of `byCategory` (R36 AC3); unordered. */
  byCategoryMember: CategoryMemberAmount[];
  /** R36 AC4 calendar: days of the month WITH spending, oldest first (`date` = `YYYY-MM-DD`). */
  byDay: { date: string; amount: number }[];
  last6Months: MonthAmount[];
  /** R118 AC6 (v23.3): the Trend card's bars, oldest → newest; ends with this month, or with the chosen one when it is older than a year. */
  last12Months?: MonthAmount[];
  /** 5 most recent expenses of the month. */
  recent: Expense[];
  /** Budgets with status 'danger'. */
  overBudget: BudgetStatus[];
  /** Members whose balance is below zero (R15 AC6). */
  overMembers: MemberBudget[];
  /** Every active member's limit / balance for the month — "My balance" card (R15 AC6). */
  members: MemberBudget[];
  /** Up to 5 open items due in the next 30 days (overdue included) + total of all of them (R14 AC6). */
  comingUp: { items: Upcoming[]; total: number };
  /** Salary banner for the dashboard month (R17 AC4). The Monthly plan card was removed (R19 AC7). */
  plan: DashboardPlan;
  /** R42 AC8 (v12): the selected month's not-counted spending — "+ ₹2,300 not counted". Missing on older servers. */
  notCounted?: { amount: number; count: number; used?: boolean };
  /** R43 AC2 (v12): the family's open Upcoming items due by the end of the CURRENT month (0 for other months). */
  dueThisMonth?: number;
}

/** GET /dashboard/year (v23.3, R118 AC1). */
export interface YearTotals {
  year: string;
  months: MonthAmount[];
  /** The group has expenses before this year. */
  earlier: boolean;
}

/** v14.1 GET /dashboard/insights (R49, design §25.5). `text` may hold `{amount}`: formatted (and masked) on the client. */
export type InsightKind = 'bill' | 'above' | 'regular' | 'below' | 'nospend' | 'biggest';
export interface Insight {
  kind: InsightKind;
  /** Stable for the month — the device's ✕ remembers it (R49 AC4). */
  key: string;
  severity: 'warning' | 'good' | 'info';
  text: string;
  amount?: number;
  link?: { path: string; query?: Record<string, string> };
}

/** v14.1 GET /dashboard/running (R50): cumulative counted totals per day. */
export interface RunningTotals {
  days: number;
  current: number[];
  /** The whole previous month; null when it had no spending. */
  previous: number[] | null;
  /** Σ member limits; null when none. */
  budget: number | null;
  previousMonth: string;
  previousLabel: string;
}

/** v14.1 GET /me/setup (R52 AC2) — step 6 (reminders) is checked on the device. */
export interface SetupStatus {
  salary: boolean;
  firstExpense: boolean;
  limits: boolean;
  regular: boolean;
  goal: boolean;
}
