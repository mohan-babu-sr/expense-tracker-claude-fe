import { inject, signal } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, filter } from 'rxjs';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { LimitMonths } from '../../shared/models';
import { closedMonthName } from '../../shared/utils/closed-month';
import { currentMonth } from '../../shared/utils/date.utils';
import { inrExact } from '../../shared/utils/money';

export interface LimitFormData {
  /** The Budgets page's month, `YYYY-MM`. */
  month: string;
}

/** A removal hands back what was there, so the page can offer Undo (v17.2, R77 AC4). */
export interface RemovedAmount {
  month: string;
  /** The months it was removed from. */
  months: LimitMonths;
  /** What the month had, and what the later ones had. */
  previous: number;
  normal: number | null;
}
export type LimitFormResult = 'saved' | { removed: RemovedAmount };

/**
 * What the budget and the limit form do the same (v19.6, R104, design §63.1): for which months, the question before a finished
 * month changes, saving. Bottom sheet on the phone, dialog elsewhere.
 */
export abstract class LimitForm<D extends LimitFormData> {
  protected readonly data = (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA)) as D;
  private readonly dialogRef = inject<MatDialogRef<unknown, LimitFormResult>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<unknown, LimitFormResult>>(MatBottomSheetRef, { optional: true });
  private readonly dialog = inject(MatDialog);
  private readonly notification = inject(NotificationService);

  protected readonly month = this.data.month;
  protected readonly finished = this.month < currentMonth();
  protected readonly only = signal(false);
  protected readonly busy = signal(false);

  protected months(): LimitMonths {
    return this.finished || this.only() ? 'only' : 'on';
  }

  /** AC4: a finished month asks first. `who` = whose amount: "Asha", "Food". */
  protected saveAmount(who: string, amount: number, request: () => Observable<unknown>): void {
    const name = closedMonthName(this.month, currentMonth());
    if (!this.finished) {
      this.run(request(), 'saved', this.only() ? `Saved for ${name} only` : `Saved from ${name} on`);
      return;
    }
    ConfirmDialog.open(this.dialog, {
      title: `Change ${name}?`,
      message: `${name} is finished. Its totals and recap will use ${inrExact(amount)} for ${who}. No other month changes.`,
      confirmText: `Change ${name}`,
      destructive: false,
    })
      .pipe(filter(Boolean))
      .subscribe(() => this.run(request(), 'saved', `${name} changed`));
  }

  /** The page shows "… removed · Undo", so no message here. */
  protected removeAmount(previous: number, normal: number | null, request: Observable<unknown>): void {
    this.run(request, { removed: { month: this.month, months: this.months(), previous, normal } });
  }

  private run(request: Observable<unknown>, result: LimitFormResult, message?: string): void {
    this.setBusy(true);
    request.subscribe({
      next: () => {
        this.setBusy(false);
        if (message) this.notification.success(message);
        this.close(result);
      },
      error: () => this.setBusy(false), // message shown by the interceptor
    });
  }

  /** While it saves, Escape and a click beside it don't close it (R100 AC3). */
  private setBusy(on: boolean): void {
    this.busy.set(on);
    if (this.dialogRef) this.dialogRef.disableClose = on;
    if (this.sheetRef) this.sheetRef.disableClose = on;
  }

  protected close(result?: LimitFormResult): void {
    this.dialogRef?.close(result);
    this.sheetRef?.dismiss(result);
  }
}

/** The words for a wrong amount; `what` = "Limit" / "Budget". */
export function limitAmountError(errors: Record<string, unknown> | null, what: string): string {
  if (errors?.['required']) return `${what} is required`;
  if (errors?.['min']) return `${what} must be greater than 0`;
  if (errors?.['decimals']) return 'Use at most 2 decimals (paise)';
  if (errors?.['tooLarge']) return 'Amount is too large (max ₹100 crore)';
  return 'Enter a valid amount';
}
