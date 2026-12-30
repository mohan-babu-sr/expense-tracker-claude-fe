import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { DuplicateMatch, Expense, ExpenseInput } from '../../models';
import { haptic } from '../../utils/motion';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { FormWindow } from '../form/form-window';
import { SalaryDialog } from '../salary-dialog/salary-dialog';
import { duplicateMessage } from './duplicate-message';

export interface SaveOptions {
  /** Present = update that expense (R3); absent = add (R1). */
  id?: string;
  /** R17 AC3 v10: my salary entered in the same form — stored first; the expense is refused without it. */
  salaryFirst?: { userId: string; month: string; amount: number };
  /** Called once the salary above is stored (even if the expense then fails) — the form hides its section. */
  onSalarySaved?: () => void;
  /** R42 AC7: the snackbar says when the expense won't count. */
  notCounted?: boolean;
}

export type SaveOutcome =
  | { status: 'saved'; expense: Expense }
  /** The user answered Cancel / Back (duplicate question, salary dialog) — the form keeps its values. */
  | { status: 'cancelled' }
  /**
   * Not saved. `fieldErrors`: the server's 400 messages per field (show them under the fields; the salary API's
   * `amount` arrives as `salary`); `message`: for a snackbar when no field takes them.
   */
  | { status: 'failed'; fieldErrors: Record<string, string>; message: string };

/**
 * What happens after Save on an expense (v14.2, T194 — moved out of the form so Quick Add uses the same steps):
 * salary first (R17 AC3), the server's 409 "salary needed" → salary dialog → try again, R30 possible duplicate →
 * "Add anyway?", then the snackbar, the haptic tick (R38 AC4) and the "expense added" event (pages refresh).
 */
@Injectable({ providedIn: 'root' })
export class ExpenseSaver {
  private readonly expenses = inject(ExpenseService);
  private readonly plan = inject(PlanService);
  private readonly dialog = inject(MatDialog);
  private readonly forms = inject(FormWindow);
  private readonly notification = inject(NotificationService);
  private readonly events = inject(ExpenseEventsService);
  private readonly group = inject(GroupService);
  private readonly auth = inject(AuthService);

  save(input: ExpenseInput, options: SaveOptions = {}): Observable<SaveOutcome> {
    const salary = options.salaryFirst;
    if (!salary) return this.saveExpense(input, options);
    return this.plan.setSalary(salary.userId, salary.month, salary.amount, skipErrorSnackbar()).pipe(
      switchMap(() => {
        options.onSalarySaved?.();
        return this.saveExpense(input, options);
      }),
      catchError((err: HttpErrorResponse) => {
        // The salary API's field is `amount` — hand it back as the form's `salary` field.
        const message: string | undefined = err.error?.errors?.amount;
        return of<SaveOutcome>({
          status: 'failed',
          fieldErrors: message ? { salary: message } : {},
          message: message ?? errorMessage(err),
        });
      }),
    );
  }

  private saveExpense(input: ExpenseInput, options: SaveOptions): Observable<SaveOutcome> {
    const request = options.id
      ? this.expenses.update(options.id, input, skipErrorSnackbar())
      : this.expenses.create(input, skipErrorSnackbar());
    return request.pipe(
      map((saved): SaveOutcome => {
        // R1 AC3; R42 AC7: say it when the expense won't count, so nobody wonders why totals didn't move.
        const message = options.id ? 'Expense updated' : 'Expense added';
        this.notification.success(options.notCounted ? `${message} · not counted in totals` : message);
        haptic(); // R38 AC4
        if (!options.id) this.events.notifyAdded(saved); // v5: pages refresh, whichever Add was used
        return { status: 'saved', expense: saved };
      }),
      catchError((err: HttpErrorResponse) => {
        const question = this.ask409(err);
        if (question) {
          return question.pipe(
            switchMap((answer) =>
              answer ? this.saveExpense({ ...input, ...answer }, options) : of<SaveOutcome>({ status: 'cancelled' }),
            ),
          );
        }
        // Server validation (400) → each message under its field (NFR3); otherwise the caller shows `message`.
        return of<SaveOutcome>({ status: 'failed', fieldErrors: err.error?.errors ?? {}, message: errorMessage(err) });
      }),
    );
  }

  /**
   * The two questions the server can answer an expense with (409); shared with Upcoming's Mark done (v18.1, R87 AC3).
   * Emits what to add to the next try, or null for Cancel (the form keeps its values). Any other error → null at once.
   * - R17 AC3: the chosen member has no salary for that month (another member, last month's date) → ask for it here.
   * - R30: someone already recorded this → "Add anyway?".
   */
  ask409(err: HttpErrorResponse): Observable<{ allowDuplicate?: true } | null> | null {
    if (err.status !== 409) return null;
    if (err.error?.code === 'SALARY_REQUIRED') {
      return this.askSalary(err.error.userId, err.error.month, err.error.message).pipe(map((ok) => (ok ? {} : null)));
    }
    if (err.error?.code === 'POSSIBLE_DUPLICATE') {
      return ConfirmDialog.open(this.dialog, {
        title: 'Possible duplicate',
        message: duplicateMessage(err.error.match as DuplicateMatch),
        confirmText: 'Add anyway',
        cancelText: 'Cancel',
        destructive: false,
      }).pipe(map((ok) => (ok ? { allowDuplicate: true as const } : null)));
    }
    return null;
  }

  private askSalary(userId: string, month: string, reason: string): Observable<boolean> {
    const member = this.group.members().find((m) => m.id === userId);
    const user = { id: userId, name: member?.name ?? 'This member' };
    const isMe = userId === this.auth.userMe()?.user.id;
    return SalaryDialog.open(this.forms, { user, month, amount: null, isMe, reason }).pipe(map((saved) => !!saved));
  }
}
