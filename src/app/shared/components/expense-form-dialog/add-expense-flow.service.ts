import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, catchError, finalize, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { PlanService } from '../../../core/services/plan.service';
import { Expense } from '../../models';
import { currentMonth } from '../../utils/date.utils';
import { ExpensePrefill } from '../expense-form/expense-form';
import { QuickAdd, isMoreDetails } from '../quick-add/quick-add';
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
  private readonly layout = inject(LayoutService);
  private readonly fullScreen = this.layout.fullScreenForms; // R45 AC3
  private readonly plan = inject(PlanService);
  private readonly auth = inject(AuthService);

  /**
   * Bug fix (T85, design §12.5): the salary check can take seconds (first request of the day, server waking). A
   * second tap meanwhile used to start a second check → TWO forms stacked → saving both added the expense twice.
   * Extra taps are ignored until the form (or the salary step) is closed.
   */
  private inProgress = false;

  open(prefill?: ExpensePrefill): Observable<Expense | undefined> {
    if (this.inProgress) return of(undefined);
    this.inProgress = true;
    return this.flow(prefill).pipe(finalize(() => (this.inProgress = false)));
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

  /**
   * v14.2 (R53 AC1, AC4): on the phone a plain Add opens Quick Add; "More details" there continues in the full form
   * with the values so far. Starting values (Add again, Record expense) and tablet / laptop → the full form.
   */
  private form(prefill?: ExpensePrefill, salaryMonth?: string): Observable<Expense | undefined> {
    if (prefill || this.layout.navMode() !== 'bar') {
      return ExpenseFormDialog.open(this.dialog, this.fullScreen(), { prefill, salaryMonth });
    }
    return QuickAdd.open(this.dialog, { salaryMonth }).pipe(
      switchMap((result) =>
        isMoreDetails(result)
          ? ExpenseFormDialog.open(this.dialog, true, {
              prefill: result.details,
              categories: result.categories,
              salaryMonth: result.salarySaved ? undefined : salaryMonth,
            })
          : of(result),
      ),
    );
  }
}
