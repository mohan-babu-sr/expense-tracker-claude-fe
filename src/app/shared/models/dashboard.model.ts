import { BudgetStatus, MemberBudget } from './budget.model';
import { Category } from './category.model';
import { Expense } from './expense.model';
import { DashboardPlan } from './plan.model';
import { Upcoming } from './upcoming.model';

export interface CategoryAmount {
  category: Category | null;
  amount: number;
}

export interface MonthAmount {
  /** `YYYY-MM` */
  month: string;
  amount: number;
}

/** GET /dashboard?month= (design §2, R7, R8 AC4). */
/** GET /api/dashboard/recap — last month in short, shown days 1–7 (R32 AC1–AC2, design §18.7). No salaries. */
export interface MonthRecap {
  /** `YYYY-MM` — the month that ended. */
  month: string;
  spent: number;
  /** vs the month before (full months); null when that month had no spending. */
  changePct: number | null;
  /** Actual savings; negative = short; null before the plan start. */
  saved: number | null;
  topCategory: { name: string; amount: number } | null;
  /** e.g. "Food budget", "Overall budget". */
  overBudget: string[];
  /** Member names whose balance ended below zero. */
  overMembers: string[];
}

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
  /** Bar chart, oldest → newest, always 6 entries. */
  last6Months: MonthAmount[];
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
}
