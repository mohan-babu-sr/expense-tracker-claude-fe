import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, catchError, finalize, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { PlanService } from '../../../core/services/plan.service';
import { Expense } from '../../models';
import { currentMonth } from '../../utils/date.utils';
import { ExpensePrefill } from '../expense-form/expense-form';
import { ExpenseFormDialog } from './expense-form-dialog';

/**
 * The ONE way to start "Add expense" (v13.4, ARCH-EXP-001, design §23.7) — header button, phone bar, empty state,
 * Add again, Upcoming's "Record expense". Salary first (R17 AC3), one flow at a time; the form itself handles
 * 409s and the snackbar, and announces the new expense through ExpenseEventsService.
 *
 * Lives next to the form (not in core/) so the form stays out of the main bundle: the phone bar reaches it through
 * a dynamic import (open-add-expense.ts).
 */
@Injectable({ providedIn: 'root' })
export class AddExpenseFlow {
  private readonly dialog = inject(MatDialog);
  private readonly fullScreen = inject(LayoutService).fullScreenForms; // R45 AC3
  private readonly plan = inject(PlanService);
  private readonly auth = inject(AuthService);

  /**
   * Bug fix (T85, design §12.5): the salary check can take seconds (first request of the day, server waking). A
   * second tap meanwhile used to start a second check → TWO forms stacked → saving both added the expense twice.
   * Extra taps are ignored until the form (or the salary step) is closed.
   */
  private inProgress = false;

  /** v23.1 (R116, design §75.1): labels the open page puts on a new expense. Only a trip's page sets them, and clears them when left. */
  pageLabelIds: string[] = [];

  open(prefill: ExpensePrefill | undefined = this.fromPage()): Observable<Expense | undefined> {
    if (this.inProgress) return of(undefined);
    this.inProgress = true;
    return this.flow(prefill).pipe(finalize(() => (this.inProgress = false)));
  }

  private fromPage(): ExpensePrefill | undefined {
    return this.pageLabelIds.length ? { labelIds: this.pageLabelIds } : undefined;
  }

  private flow(prefill?: ExpensePrefill): Observable<Expense | undefined> {
    const me = this.auth.userMe()?.user ?? null;
    if (!me) return this.form(prefill);
    const month = currentMonth();
    // v10 (R17 AC3, design §18.3): a missing salary opens the form straight away with a salary section at the top.
    return this.plan.isSalaryMissing(me.id, month).pipe(
      catchError(() => of(false)),
      switchMap((missing) => this.form(prefill, missing ? month : undefined)),
    );
  }

  /** v23.0 (R115 AC2): one form on every size. */
  private form(prefill?: ExpensePrefill, salaryMonth?: string): Observable<Expense | undefined> {
    return ExpenseFormDialog.open(this.dialog, this.fullScreen(), { prefill, salaryMonth });
  }
}
