import { Category } from '../../shared/models';

/** The same span of both years; `partial` = some months of this year have nothing to compare with. */
export interface Compared {
  now: number;
  before: number;
  partial: boolean;
}

/** GET /dashboard/year/details (v25.0, design §80.1). */
export interface YearDetails {
  year: string;
  /** Today in the running year, else null. */
  toDay: string | null;
  months: { month: string; amount: number; before: number | null }[];
  total: number;
  compared: Compared | null;
  /** Largest first; `category` null = it is gone. */
  categories: { category: Category | null; amount: number; compared: { now: number; before: number } | null; months: number[] }[];
  members: { id: string; name: string; amount: number }[];
  biggest: { what: string; date: string; amount: number } | null;
  trips: { names: string[]; amount: number } | null;
  notCounted: number;
  /** The group's first month with expenses. */
  first: string | null;
  earlier: boolean;
  /** The plan's first month; null = no plan. */
  planFrom: string | null;
}

/** GET /dashboard/year/savings: finished plan months only. */
export interface YearSavings {
  months: { month: string; actual: number; before: number | null }[];
  total: number;
  compared: Compared | null;
}
