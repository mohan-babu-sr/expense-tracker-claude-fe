import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import {
  ExtraIncomeInput,
  GoalAmount,
  PlanMonth,
  RegularEntry,
  RegularItem,
  RegularItemInput,
  Savings,
  SavingsGoalChange,
  SavingsGoalInput,
  WithdrawalInput,
} from '../../shared/models';
import { onceHeaders } from '../../shared/utils/request-id';
import { quietContext, skipErrorSnackbar } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';

/** /api/plan, /api/regular-items, /api/savings — monthly plan, savings & extra income (R17–R20, design §12.4). */
@Injectable({ providedIn: 'root' })
export class PlanService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/plan`;
  private readonly itemsUrl = `${API_URL}/regular-items`;
  private readonly savingsUrl = `${API_URL}/savings`;

  /**
   * `userId:month` pairs known to have a salary — so "Add expense" only asks the server once per month
   * (R17 AC3). A salary can't be removed, so a pair never needs to leave the set.
   */
  private readonly salaryKnown = new Set<string>();

  /** GET /plan?month= — one month's salaries, regular checklist and numbers. */
  get(month: string, context?: HttpContext): Observable<PlanMonth> {
    return this.http.get<PlanMonth>(this.url, { params: { month }, context }).pipe(tap((p) => this.remember(p)));
  }

  /** Set a member's salary for a month (any member may set anyone's — R17 AC2). Returns the updated month. */
  setSalary(userId: string, month: string, amount: number, context?: HttpContext): Observable<PlanMonth> {
    return this.http
      .put<PlanMonth>(`${this.url}/salaries/${userId}`, { amount }, { params: { month }, context })
      .pipe(tap((p) => this.remember(p)));
  }

  /**
   * True when `userId` must enter a salary before adding an expense in `month` (R17 AC3).
   * Background check: no progress bar, no snackbar — if it fails, the form opens and the server decides.
   */
  isSalaryMissing(userId: string, month: string): Observable<boolean> {
    if (this.salaryKnown.has(`${userId}:${month}`)) return of(false);
    // Progress bar ON (T85): on a slow first request the user must see that the Add tap is being handled.
    const context = skipErrorSnackbar();
    // v13.3 (ARCH-EXP-003): the small salary-status check, not the whole month plan.
    return this.salaryStatus(userId, month, context).pipe(
      map((s) => {
        if (!s.missing) this.salaryKnown.add(`${userId}:${month}`);
        return s.missing;
      }),
    );
  }

  /** GET /plan/salary-status — `previousAmount` only comes back for the signed-in member's own salary (R22). */
  private salaryStatus(userId: string, month: string, context: HttpContext) {
    return this.http.get<{ started: boolean; missing: boolean; previousAmount: number | null }>(`${this.url}/salary-status`, {
      params: { month, userId },
      context,
    });
  }

  /**
   * `userId`'s salary for the month BEFORE `month`, or null (not entered, before the plan start, or the request
   * failed) — for the "Same as last month" button (R17 AC3 v10, design §18.3). Quiet: no progress bar, no
   * snackbar. Callers must not show the amount until the user taps the button (salary privacy, R22).
   */
  previousSalary(userId: string, month: string): Observable<number | null> {
    const context = quietContext();
    return this.salaryStatus(userId, month, context).pipe(
      map((s) => s.previousAmount),
      catchError(() => of(null)),
    );
  }

  /** This month's amount and/or the Paid tick of one regular entry (R18 AC3). */
  updateEntry(id: string, change: { amount?: number; paid?: boolean }, context?: HttpContext): Observable<RegularEntry> {
    return this.http.put<RegularEntry>(`${this.url}/regular-entries/${id}`, change, { context });
  }

  listItems(): Observable<RegularItem[]> {
    return this.http.get<RegularItem[]>(this.itemsUrl);
  }

  /** `requestId`: the same for every try, so a repeat makes no second one (R103). */
  createItem(input: RegularItemInput, requestId: string, context?: HttpContext): Observable<RegularItem> {
    return this.http.post<RegularItem>(this.itemsUrl, input, { context, headers: onceHeaders(requestId) });
  }

  updateItem(id: string, input: RegularItemInput, context?: HttpContext): Observable<RegularItem> {
    return this.http.put<RegularItem>(`${this.itemsUrl}/${id}`, input, { context });
  }

  deleteItem(id: string): Observable<void> {
    return this.http.delete<void>(`${this.itemsUrl}/${id}`);
  }

  getSavings(): Observable<Savings> {
    return this.http.get<Savings>(this.savingsUrl);
  }

  /** Record a withdrawal; returns the updated savings. 409 NOT_ENOUGH_SAVINGS when it's more than saved. */
  withdraw(input: WithdrawalInput, requestId: string, context?: HttpContext): Observable<Savings> {
    return this.http.post<Savings>(`${this.savingsUrl}/withdrawals`, input, { context, headers: onceHeaders(requestId) });
  }

  deleteWithdrawal(id: string): Observable<void> {
    return this.http.delete<void>(`${this.savingsUrl}/withdrawals/${id}`);
  }

  /** Record extra income (R20); returns the updated savings. 400 on `date` when it's before the plan start. */
  addExtraIncome(input: ExtraIncomeInput, requestId: string, context?: HttpContext): Observable<Savings> {
    return this.http.post<Savings>(`${this.savingsUrl}/extra-income`, input, { context, headers: onceHeaders(requestId) });
  }

  deleteExtraIncome(id: string): Observable<void> {
    return this.http.delete<void>(`${this.savingsUrl}/extra-income/${id}`);
  }

  // ---- Savings goals (R37; several since v26.2, R127, design §83.5). Each answer is the updated savings. ----
  addGoal(input: SavingsGoalInput, requestId: string, context?: HttpContext): Observable<Savings> {
    return this.http.post<Savings>(`${this.savingsUrl}/goals`, input, { context, headers: onceHeaders(requestId) });
  }

  updateGoal(id: string, input: SavingsGoalChange, context?: HttpContext): Observable<Savings> {
    return this.http.put<Savings>(`${this.savingsUrl}/goals/${id}`, input, { context });
  }

  /** `share`: money shared out, remembered for "As last time". */
  setGoalAmounts(goals: GoalAmount[], share: boolean, context?: HttpContext): Observable<Savings> {
    return this.http.put<Savings>(`${this.savingsUrl}/goals/amounts`, { goals, share }, { context });
  }

  reopenGoal(id: string): Observable<Savings> {
    return this.http.post<Savings>(`${this.savingsUrl}/goals/${id}/reopen`, {});
  }

  deleteGoal(id: string): Observable<void> {
    return this.http.delete<void>(`${this.savingsUrl}/goals/${id}`);
  }

  /** I have seen the animation. Nothing to say when it fails: it plays once more another day. */
  cheered(id: string): Observable<void> {
    return this.http.post<void>(`${this.savingsUrl}/goals/${id}/cheered`, {}, { context: quietContext() });
  }

  private remember(plan: PlanMonth): void {
    for (const s of plan.salaries) if (s.amount !== null) this.salaryKnown.add(`${s.user.id}:${plan.month}`);
  }
}
