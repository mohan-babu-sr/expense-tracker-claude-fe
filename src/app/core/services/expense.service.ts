import { HttpClient, HttpContext, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ShopSuggestion,
  ExpenseBulkInput,
  ExpenseBulkResult,
  Expense,
  ExpenseBatchInput,
  ExpenseBatchResult,
  ExpenseFilter,
  ExpenseHints,
  ExpenseInput,
  ExpensePage,
  ExpenseRefund,
  PageSize,
} from '../../shared/models';
import { quietContext, skipErrorSnackbar } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';

/** Filter object → query params; empty values are left out. Shared by list and export. */
export function toFilterParams(filter: ExpenseFilter): HttpParams {
  let params = new HttpParams();
  if (filter.from || filter.to) {
    if (filter.from) params = params.set('from', filter.from);
    if (filter.to) params = params.set('to', filter.to);
  } else if (filter.month) {
    params = params.set('month', filter.month);
  }
  if (filter.categoryIds?.length) params = params.set('categoryIds', filter.categoryIds.join(','));
  if (filter.paymentMethod) params = params.set('paymentMethod', filter.paymentMethod);
  if (filter.cardId) params = params.set('cardId', filter.cardId); // v26.0 (R122 AC7)
  if (filter.userId) params = params.set('userId', filter.userId);
  if (filter.labelId) params = params.set('labelId', filter.labelId); // R114 AC6
  if (filter.q?.trim()) params = params.set('q', filter.q.trim());
  if (filter.counted && filter.counted !== 'all') params = params.set('counted', filter.counted); // R42 AC6
  return params;
}

/** /api/expenses (R1–R4, R6, R9). */
@Injectable({ providedIn: 'root' })
export class ExpenseService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/expenses`;

  /** Filtered page, newest first, with `total` and `totalAmount` for all matches. */
  list(filter: ExpenseFilter, page = 1, pageSize: PageSize = 10): Observable<ExpensePage<Expense>> {
    const params = toFilterParams(filter).set('page', page).set('pageSize', pageSize);
    return this.http.get<ExpensePage<Expense>>(this.url, { params });
  }

  get(id: string): Observable<Expense> {
    return this.http.get<Expense>(`${this.url}/${id}`);
  }

  /** `context`: e.g. skipErrorSnackbar() when the form maps 400 field errors inline. */
  create(input: ExpenseInput, context?: HttpContext): Observable<Expense> {
    return this.http.post<Expense>(this.url, input, { context });
  }

  /** v26.0 (R123): money that came back; the expense's `amount` in the answer is what is left. */
  setRefund(id: string, refund: ExpenseRefund, context?: HttpContext): Observable<Expense> {
    return this.http.put<Expense>(`${this.url}/${id}/refund`, refund, { context });
  }

  removeRefund(id: string, context?: HttpContext): Observable<Expense> {
    return this.http.delete<Expense>(`${this.url}/${id}/refund`, { context });
  }

  update(id: string, input: ExpenseInput, context?: HttpContext): Observable<Expense> {
    return this.http.put<Expense>(`${this.url}/${id}`, input, { context });
  }

  /** Soft delete — can be undone with restore() (R4). */
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  restore(id: string): Observable<Expense> {
    return this.http.post<Expense>(`${this.url}/${id}/restore`, {});
  }

  /**
   * Add several (R55 AC6, design §25.8): all rows or none. 400 `{ errors: [{ index, field, message }] }`, 409
   * `SALARY_REQUIRED` `{ missing }` / `POSSIBLE_DUPLICATES` `{ rows }` — the page handles them (no error snackbar).
   */
  createBatch(body: ExpenseBatchInput): Observable<ExpenseBatchResult> {
    return this.http.post<ExpenseBatchResult>(`${this.url}/batch`, body, { context: skipErrorSnackbar() });
  }

  /**
   * Select many (R58, design §25.11): change / delete / restore many of my expenses; all or nothing. 409
   * `SALARY_REQUIRED` `{ missing }` is handled by the page (no error snackbar); 403 / 404 / 400 say why.
   */
  bulk(body: ExpenseBulkInput): Observable<ExpenseBulkResult> {
    return this.http.post<ExpenseBulkResult>(`${this.url}/bulk`, body, { context: skipErrorSnackbar() });
  }

  /** Undo of Add several (R55 AC7): removes the whole batch, whoever it was Paid by. */
  undoBatch(batchId: string): Observable<{ removed: number }> {
    return this.http.delete<{ removed: number }>(`${this.url}/batch/${batchId}`);
  }

  /**
   * Shops used before, with their category (R1 AC1a, R115 AC8). Silent: no progress bar (it fires while typing) and no
   * error snackbar (missing suggestions are not worth interrupting the user for).
   */
  shops(q: string): Observable<ShopSuggestion[]> {
    return this.http.get<ShopSuggestion[]>(`${this.url}/merchants`, {
      params: { q, with: 'category' },
      context: quietContext(),
    });
  }

  /**
   * What the Add form can fill in (R33): the category last used with `merchant`, and my last payment method.
   * Quiet like `shops()` — a failure just means nothing is filled in.
   */
  hints(merchant?: string): Observable<ExpenseHints> {
    return this.http.get<ExpenseHints>(`${this.url}/hints`, {
      params: merchant ? { merchant } : {},
      context: quietContext(),
    });
  }

  /**
   * Excel file (R95): the ticked expenses (`ids`), or all the filter matches without `exceptIds`. Full response so the
   * caller can read the file name from the Content-Disposition header. POST: many ids don't fit in an address.
   */
  export(filter: ExpenseFilter, only: { ids?: string[]; exceptIds?: string[] } = {}): Observable<HttpResponse<Blob>> {
    const params = toFilterParams(filter);
    const fields = Object.fromEntries(params.keys().map((k) => [k, params.get(k)]));
    return this.http.post(`${this.url}/export`, { ...fields, ...only }, {
      responseType: 'blob',
      observe: 'response',
    });
  }
}
