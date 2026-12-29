import { Category } from './category.model';
import { BudgetLevel } from './budget.model';

/** v22.0 (R114): a label with dates is a trip (or an event). */
export interface Trip {
  /** `YYYY-MM-DD`, both days belong to it. */
  from: string;
  to: string;
  /** null = it only adds up. */
  budget: number | null;
  /** The level of its budget; null without one. */
  status: BudgetLevel | null;
}

/** GET /api/labels. `total`: counted expenses only, all dates. */
export interface Label {
  id: string;
  name: string;
  trip: Trip | null;
  expenseCount: number;
  total: number;
}

export interface LabelInput {
  name: string;
  /** Left out = the trip stays as it is; null = a plain label. */
  trip?: { from: string; to: string; budget?: number | null } | null;
}

/** GET /api/labels/:id/summary: the trip page. */
export interface LabelSummary extends Label {
  byCategory: { category: Category | null; amount: number; count: number }[];
  byPerson: { user: { id: string; name: string }; amount: number; count: number }[];
}

/** One expense's labels put on and taken off. */
export interface LabelChange {
  id: string;
  add: string[];
  remove: string[];
}

/** POST /expenses/labels: works on everybody's expenses (AC16). `items` = what `undo` answered. */
export type ExpenseLabelsInput = { ids: string[]; add?: string[]; remove?: string[] } | { items: LabelChange[] };
export interface ExpenseLabelsResult {
  count: number;
  undo: LabelChange[];
}
