/** A page of results (GET /expenses — NFR1). */
export interface PaginatedResponse<T> {
  items: T[];
  /** Number of matching items across all pages. */
  total: number;
  page: number;
  pageSize: number;
}

/** GET /expenses also returns the sum of all matching expenses (R2 AC3). */
export interface ExpensePage<T> extends PaginatedResponse<T> {
  totalAmount: number;
  /** R34 AC2: whole-day totals (same filters) for the days on this page; missing from older servers. */
  dayTotals?: Record<string, number>;
  /** R42 AC6–AC7 (v12): not-counted part of the matching expenses (`totalAmount` is counted only). */
  notCountedAmount?: number;
}

export type PageSize = 10 | 25 | 50;
