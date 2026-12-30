import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { Observable } from 'rxjs';
import { Budget, BudgetInput, BudgetSummary, LimitMonths, MemberBudget, Transfer, TransferInput } from '../../shared/models';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/** /api/budgets (R8, R15). Budgets and limits are written by the owner only, a transfer by one of its two people (R98). */
@Injectable({ providedIn: 'root' })
export class BudgetService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/budgets`;
  private readonly me = inject(AuthService).userMe;
  /**
   * The month the Budgets page showed last, so that Back from a trip draws it at once (v24.1, R120 AC14, AC18). Only in memory, and gone
   * with another account or group.
   */
  readonly last = linkedSignal<string, { month: string; summary: BudgetSummary } | null>({
    source: computed(() => `${this.me()?.user.id}|${this.me()?.group?.id}`),
    computation: () => null,
  });

  /** Budgets with spent / percent / status for `month` (YYYY-MM; default current). */
  getStatus(month?: string): Observable<BudgetSummary> {
    return this.http.get<BudgetSummary>(this.url, { params: month ? { month } : {} });
  }

  /** Set, change or (amount null) remove a category budget. */
  save(input: BudgetInput): Observable<Budget | null> {
    return this.http.put<Budget | null>(this.url, input);
  }

  /** Set (or clear with null) a member's limit from `month` on or for that month only (R104 AC1); returns their row for it. */
  setMemberLimit(userId: string, limit: number | null, month: string, months: LimitMonths): Observable<MemberBudget> {
    return this.http.put<MemberBudget>(`${this.url}/members/${userId}`, { limit, months }, { params: { month } });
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
