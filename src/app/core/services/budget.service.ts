import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Budget, BudgetInput, BudgetSummary, MemberBudget, Transfer, TransferInput } from '../../shared/models';
import { API_URL } from './api-url';

/** /api/budgets (R8, R15). Budgets and limits are written by the owner only, a transfer by one of its two people (R98). */
@Injectable({ providedIn: 'root' })
export class BudgetService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/budgets`;

  /** Budgets with spent / percent / status for `month` (YYYY-MM; default current). */
  getStatus(month?: string): Observable<BudgetSummary> {
    return this.http.get<BudgetSummary>(this.url, { params: month ? { month } : {} });
  }

  /** Create or update a category budget. */
  save(input: BudgetInput): Observable<Budget> {
    return this.http.put<Budget>(this.url, input);
  }

  /** Set (or clear with null) a member's monthly limit; returns their row for `month` (R15 AC1). */
  setMemberLimit(userId: string, limit: number | null, month?: string): Observable<MemberBudget> {
    return this.http.put<MemberBudget>(`${this.url}/members/${userId}`, { limit }, { params: month ? { month } : {} });
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }

  addTransfer(input: TransferInput, context?: HttpContext): Observable<Transfer> {
    return this.http.post<Transfer>(`${this.url}/transfers`, input, { context });
  }

  updateTransfer(id: string, input: TransferInput, context?: HttpContext): Observable<Transfer> {
    return this.http.put<Transfer>(`${this.url}/transfers/${id}`, input, { context });
  }

  deleteTransfer(id: string, context?: HttpContext): Observable<void> {
    return this.http.delete<void>(`${this.url}/transfers/${id}`, { context });
  }
}
