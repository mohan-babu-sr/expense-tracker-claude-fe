import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { NamedUser, PlanMonth } from '../../models';
import { applyServerErrors } from '../../utils/server-errors';
import { closedMonthSavingsEffect } from '../../utils/closed-month';
import { currentMonth, monthLabel } from '../../utils/date.utils';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { maxAmount, twoDecimals } from '../../utils/validators';

export interface SalaryDialogData {
  user: NamedUser;
  /** `YYYY-MM`. */
  month: string;
  /** Current amount (edit) or null (not entered yet). */
  amount: number | null;
  /** The signed-in member — the title says "Your salary". */
  isMe: boolean;
  /** Optional line above the field, e.g. why it's asked before adding an expense (R17 AC3). */
  reason?: string;
}

/**
 * Enter / edit one member's salary for one month (R17 AC1–AC2). Shared because three places open it:
 * the Plan page, the dashboard banner and the "salary first" step before adding an expense (R17 AC3).
 * Closes with the updated PlanMonth, or undefined when cancelled.
 */
@Component({
  selector: 'app-salary-dialog',
  standalone: false,
  templateUrl: './salary-dialog.html',
  styleUrl: './salary-dialog.scss',
})
export class SalaryDialog {
  protected readonly data = inject<SalaryDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<SalaryDialog, PlanMonth>>(MatDialogRef);
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  protected readonly busy = signal(false);
  protected readonly monthLabel = monthLabel(this.data.month);
  protected readonly title = this.data.isMe ? 'Your salary' : `${this.data.user.name}'s salary`;

  protected readonly form = inject(FormBuilder).group({
    amount: [this.data.amount, [Validators.required, Validators.min(0), maxAmount, twoDecimals]],
  });

  /**
   * "Same as last month" (R17 AC3 v10, design §18.3): only for MY OWN salary that isn't entered yet — never for
   * another member's (it would show their salary without a PIN, R22). The amount stays hidden until the tap.
   */
  protected readonly previousAmount = signal<number | null>(null);

  constructor() {
    if (this.data.isMe && this.data.amount === null) {
      this.planService
        .previousSalary(this.data.user.id, this.data.month)
        .pipe(takeUntilDestroyed())
        .subscribe((amount) => this.previousAmount.set(amount));
    }
  }

  protected useLastMonth(): void {
    const amount = this.previousAmount();
    if (amount === null) return;
    this.form.controls.amount.setValue(amount);
    this.form.controls.amount.markAsTouched();
  }

  static open(dialog: MatDialog, data: SalaryDialogData): Observable<PlanMonth | undefined> {
    return dialog
      .open<SalaryDialog, SalaryDialogData, PlanMonth>(SalaryDialog, {
        data,
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'input',
      })
      .afterClosed();
  }

  protected amountError(): string {
    const e = this.form.controls.amount.errors;
    if (e?.['server']) return e['server'];
    if (e?.['required']) return 'Salary is required — enter 0 if there was no income';
    if (e?.['min']) return 'Salary cannot be negative';
    if (e?.['decimals']) return 'Use at most 2 decimals (paise)';
    if (e?.['tooLarge']) return 'Amount is too large (max ₹100 crore)';
    return 'Enter a valid amount';
  }

  /** @param confirmed true once the user said "Save anyway" for a closed month (R31 v13.3) — don't ask twice. */
  protected save(confirmed = false): void {
    if (this.form.invalid || this.busy()) return;
    const amount = Number(this.form.getRawValue().amount);
    // R31 v13.3 (owner Q9): CHANGING a closed month's salary changes its savings → ask. Entering a missing one doesn't
    // ask (like a forgotten expense, R31 AC4).
    const effect = this.data.amount === null ? null : closedMonthSavingsEffect(this.data.month, amount - this.data.amount, currentMonth());
    if (effect && !confirmed) {
      ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: effect, confirmText: 'Save anyway', destructive: false })
        .subscribe((ok) => ok && this.save(true));
      return;
    }
    this.busy.set(true);
    this.planService.setSalary(this.data.user.id, this.data.month, amount, skipErrorSnackbar()).subscribe({
      next: (plan) => {
        this.notification.success('Salary saved');
        this.dialogRef.close(plan);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }
}
