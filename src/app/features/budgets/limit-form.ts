import { inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, filter } from 'rxjs';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { formPopup, popupData } from '../../shared/components/form/form-popup';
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
 * month changes, saving.
 */
export abstract class LimitForm<D extends LimitFormData> {
  protected readonly data = popupData<D>();
  protected readonly popup = formPopup<LimitFormResult>();
  private readonly dialog = inject(MatDialog);
  private readonly notification = inject(NotificationService);

  protected readonly month = this.data.month;
  protected readonly finished = this.month < currentMonth();
  protected readonly only = signal(false);
  protected readonly name = closedMonthName(this.data.month, currentMonth());

  protected months(): LimitMonths {
    return this.finished || this.only() ? 'only' : 'on';
  }

  /** AC4: a finished month asks first. `who` = whose amount: "Asha", "Food". */
  protected saveAmount(who: string, amount: number, request: () => Observable<unknown>): void {
    const name = this.name;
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
    this.popup.saving.set(true);
    request.subscribe({
      next: () => {
        if (message) {
          this.notification.success(message);
          this.popup.finish(result);
        } else this.popup.close(result);
      },
      error: () => this.popup.saving.set(false), // message shown by the interceptor
    });
  }
}
