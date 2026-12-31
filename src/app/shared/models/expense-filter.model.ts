import { PaymentMethod } from './expense.model';

/**
 * Expense filters (design §2 "Common expense filters", R6).
 * Either `month` OR a custom `from`/`to` range is used; the range wins when set.
 */
export interface ExpenseFilter {
  /** `YYYY-MM` — default: current month. */
  month?: string;
  /** `YYYY-MM-DD` */
  from?: string;
  /** `YYYY-MM-DD` */
  to?: string;
  categoryIds?: string[];
  paymentMethod?: PaymentMethod;
  /** v26.0 (R122 AC7): one card; `paymentMethod` is then Card. */
  cardId?: string;
  /** v22.0 (R114 AC6): with a label and no month or range, all dates. */
  labelId?: string;
  /** Member id (R12 v2 / R13 AC9). */
  userId?: string;
  /** Search text in note or merchant. */
  q?: string;
  /** R42 AC6 (v12): all (default) / yes = counted only / no = only the not-counted category. */
  counted?: CountedFilter;
}

export type CountedFilter = 'all' | 'yes' | 'no';
