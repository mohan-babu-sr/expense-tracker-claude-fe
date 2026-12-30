import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { NamedUser, PlanMonth } from '../../models';
import { closedMonthName, closedMonthSavingsEffect } from '../../utils/closed-month';
import { currentMonth } from '../../utils/date.utils';
import { amountOf, amountOrZero } from '../../utils/expense-validators';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { AMOUNT_WORDS, formPopup, popupData } from '../form/form-popup';
import { FormWindow } from '../form/form-window';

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
 * Enter / edit one member's salary for one month (R17 AC1–AC2; v24.0 look: R119). Shared because three places open it:
 * the Plan page, the dashboard banner and the "salary first" step before adding an expense (R17 AC3).
 * Closes with the updated PlanMonth, or undefined when cancelled.
 */
@Component({
  selector: 'app-salary-dialog',
  standalone: false,
  templateUrl: './salary-dialog.html',
})
export class SalaryDialog {
  protected readonly data = popupData<SalaryDialogData>();
  protected readonly popup = formPopup<PlanMonth>();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);

  protected readonly title = this.data.amount === null ? 'Add salary' : 'Edit salary';
  protected readonly label = `${this.data.isMe ? 'Your' : `${this.data.user.name}’s`} salary for ${closedMonthName(this.data.month, currentMonth())}`;
  protected readonly form = inject(FormBuilder).group({ amount: [String(this.data.amount ?? ''), amountOrZero] });

  /**
   * "Same as last month" (R17 AC3 v10, design §18.3): only for MY OWN salary that isn't entered yet — never for
   * another member's (it would show their salary without a PIN, R22). The amount stays hidden until the tap.
   */
  protected readonly previousAmount = signal<number | null>(null);
  protected readonly offersPrevious = computed(() => this.previousAmount() !== null);

  constructor() {
    if (this.data.isMe && this.data.amount === null) {
      this.planService
        .previousSalary(this.data.user.id, this.data.month)
        .pipe(takeUntilDestroyed())
        .subscribe((amount) => this.previousAmount.set(amount));
    }
  }

  protected useLastMonth(): void {
    this.form.controls.amount.setValue(String(this.previousAmount()));
  }

  static open(forms: FormWindow, data: SalaryDialogData): Observable<PlanMonth | undefined> {
    return forms.open<SalaryDialog, SalaryDialogData, PlanMonth>(SalaryDialog, { data, label: data.isMe ? 'Your salary' : `Salary of ${data.user.name}`, start: 'amount' });
  }

  protected error(): string {
    return this.popup.error(this.form.controls.amount, { ...AMOUNT_WORDS, required: 'Enter the salary, or 0 if there was no income' });
  }

  /** @param confirmed true once the user said "Save anyway" for a closed month (R31 v13.3) — don't ask twice. */
  protected save(confirmed = false): void {
    if (!this.popup.check(this.form)) return;
    const amount = amountOf(this.form.getRawValue().amount) ?? 0;
    // R31 v13.3 (owner Q9): CHANGING a closed month's salary changes its savings → ask. Entering a missing one doesn't
    // ask (like a forgotten expense, R31 AC4).
    const effect = this.data.amount === null ? null : closedMonthSavingsEffect(this.data.month, amount - this.data.amount, currentMonth());
    if (effect && !confirmed) {
      ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: effect, confirmText: 'Save anyway', destructive: false })
        .subscribe((ok) => ok && this.save(true));
      return;
    }
    this.popup.send(this.planService.setSalary(this.data.user.id, this.data.month, amount, skipErrorSnackbar()), this.form, (plan) => {
      this.notification.success('Salary saved');
      this.popup.finish(plan);
    });
  }
}
