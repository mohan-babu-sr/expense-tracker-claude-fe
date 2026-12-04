import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { Savings, SavingsGoal } from '../../../shared/models';
import { addMonths, currentMonth, monthToDate } from '../../../shared/utils/date.utils';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { twoDecimals } from '../../../shared/utils/validators';

export interface GoalDialogData {
  goal: SavingsGoal | null;
}

/** How far ahead the target month can be picked (5 years). */
const MONTHS_AHEAD = 60;

/**
 * Set or edit the group's one savings goal (R37 AC1): name, target, optional target month.
 * The month is a list (this month … 5 years on) instead of a native month input, which looks different in every
 * browser. A stored month that has since passed stays in the list so editing the name alone still works.
 * Closes with the updated savings.
 */
@Component({
  selector: 'app-goal-dialog',
  standalone: false,
  templateUrl: './goal-dialog.html',
  styleUrl: './goal-dialog.scss',
})
export class GoalDialog {
  protected readonly data = inject<GoalDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<GoalDialog, Savings>>(MatDialogRef);
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);

  protected readonly busy = signal(false);
  protected readonly months: { value: string; label: string }[] = (() => {
    const fmt = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
    const now = currentMonth();
    const list = Array.from({ length: MONTHS_AHEAD }, (_, i) => addMonths(now, i));
    const stored = this.data.goal?.targetMonth;
    const options = list.map((m) => ({ value: m, label: fmt.format(monthToDate(m)) }));
    if (stored && stored < now) options.unshift({ value: stored, label: `${fmt.format(monthToDate(stored))} (passed)` });
    return options;
  })();

  protected readonly form = inject(FormBuilder).group({
    name: [this.data.goal?.name ?? '', [Validators.required, Validators.maxLength(40)]],
    target: [this.data.goal?.target ?? (null as number | null), [Validators.required, Validators.min(0.01), twoDecimals]],
    targetMonth: [this.data.goal?.targetMonth ?? (null as string | null)],
  });

  static open(dialog: MatDialog, data: GoalDialogData): Observable<Savings | undefined> {
    return dialog
      .open<GoalDialog, GoalDialogData, Savings>(GoalDialog, {
        data,
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
      })
      .afterClosed();
  }

  protected error(field: keyof typeof this.form.controls): string {
    const e = this.form.controls[field].errors;
    if (!e) return '';
    if (e['server']) return e['server'];
    switch (field) {
      case 'name':
        return e['required'] ? 'Name is required' : 'At most 40 characters';
      case 'target':
        if (e['required']) return 'Target is required';
        if (e['min']) return 'Target must be greater than 0';
        if (e['decimals']) return 'Use at most 2 decimals (paise)';
        return 'Enter a valid amount';
      default:
        return 'Invalid value';
    }
  }

  protected save(): void {
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.planService
      .setGoal({ name: v.name!.trim(), target: Number(v.target), targetMonth: v.targetMonth ?? null }, skipErrorSnackbar())
      .subscribe({
        next: (savings) => {
          this.notification.success(this.data.goal ? 'Goal updated' : 'Goal set');
          this.dialogRef.close(savings);
        },
        error: (err: HttpErrorResponse) => {
          this.busy.set(false);
          if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
        },
      });
  }
}
