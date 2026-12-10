import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, concatMap, from, toArray } from 'rxjs';
import { errorMessage } from '../../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../../core/services/notification.service';
import { PlanService } from '../../../../core/services/plan.service';
import { MissingSalary } from '../../../../shared/models';
import { monthLabel } from '../../../../shared/utils/date.utils';
import { maxAmount, twoDecimals } from '../../../../shared/utils/validators';

export interface BatchSalaryData {
  missing: MissingSalary[];
  me: string;
}

/**
 * Add several, salary first (R55 AC6, R17 AC3): ONE dialog lists every member + month the rows need ("Your salary
 * for November", "Priya's salary for December"); mine offers Same as last month (R17 v10 — the amount shows only
 * after the tap, R22). Saves them all, then the page saves the expenses. Returns true when every salary is stored.
 */
@Component({
  selector: 'app-batch-salary-dialog',
  standalone: false,
  templateUrl: './batch-salary-dialog.html',
  styleUrl: './batch-salary-dialog.scss',
})
export class BatchSalaryDialog {
  protected readonly data = inject<BatchSalaryData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<BatchSalaryDialog, boolean>>(MatDialogRef);
  private readonly plan = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly amounts = new FormArray(
    this.data.missing.map(
      () => new FormControl<number | null>(null, [Validators.required, Validators.min(0), twoDecimals, maxAmount]),
    ),
  );
  /** Last month's salary per line (mine only) — never rendered, only put into the field on the tap. */
  protected readonly previous = signal<(number | null)[]>(this.data.missing.map(() => null));
  protected readonly saving = signal(false);

  constructor() {
    this.data.missing.forEach((m, i) => {
      if (m.userId !== this.data.me) return;
      this.plan
        .previousSalary(m.userId, m.month)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((amount) => this.previous.update((list) => list.map((v, k) => (k === i ? amount : v))));
    });
  }

  protected title(m: MissingSalary): string {
    const month = monthLabel(m.month).split(' ')[0];
    return m.userId === this.data.me ? `Your salary for ${month}` : `${m.name}'s salary for ${month}`;
  }

  protected sameAsLast(i: number): void {
    const amount = this.previous()[i];
    if (amount === null) return;
    this.amounts.at(i).setValue(amount);
    this.amounts.at(i).markAsTouched();
  }

  protected error(i: number): string {
    const e = this.amounts.at(i).errors;
    if (!e) return '';
    if (e['required']) return 'Enter the salary — 0 if there was no income';
    if (e['min']) return 'Salary cannot be negative';
    if (e['decimals']) return 'Use at most 2 decimals (paise)';
    if (e['tooLarge']) return 'Amount is too large (max ₹100 crore)';
    return 'Enter a valid amount';
  }

  protected save(): void {
    if (this.amounts.invalid || this.saving()) {
      this.amounts.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    // One after another: a failure stops at that line, and the ones already stored stay stored (they're right).
    from(this.data.missing.map((m, i) => ({ m, amount: Number(this.amounts.at(i).value) })))
      .pipe(
        concatMap(({ m, amount }) => this.plan.setSalary(m.userId, m.month, amount, skipErrorSnackbar())),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.ref.close(true),
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.notification.error(errorMessage(err));
        },
      });
  }

  static open(dialog: MatDialog, data: BatchSalaryData): Observable<boolean | undefined> {
    return dialog
      .open<BatchSalaryDialog, BatchSalaryData, boolean>(BatchSalaryDialog, {
        data,
        width: '520px',
        maxWidth: 'calc(100vw - 32px)',
      })
      .afterClosed();
  }
}
