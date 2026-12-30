import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { RegularEntry } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { closedMonthName, closedMonthSavingsEffect } from '../../../shared/utils/closed-month';
import { currentMonth, monthLabel } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';

/**
 * Change ONE month's amount of a regular item (R18 AC3; v24.0 look: R119), e.g. a higher electricity bill.
 * The item itself (and every other month) keeps its usual amount.
 */
@Component({
  selector: 'app-regular-entry-dialog',
  standalone: false,
  templateUrl: './regular-entry-dialog.html',
})
export class RegularEntryDialog {
  protected readonly entry = popupData<RegularEntry>();
  protected readonly popup = formPopup<RegularEntry>();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  protected readonly month = closedMonthName(this.entry.month, currentMonth());

  protected readonly form = inject(FormBuilder).group({ amount: [String(this.entry.amount), amountSum] });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly saveLabel = computed(() => {
    const amount = amountOf(this.value().amount);
    return amount === null ? 'Save' : `Save ${rupees(amount)}`;
  });

  static open(forms: FormWindow, entry: RegularEntry): Observable<RegularEntry | undefined> {
    return forms.open<RegularEntryDialog, RegularEntry, RegularEntry>(RegularEntryDialog, { data: entry, label: `${entry.name}, this month's amount`, start: 'amount' });
  }

  protected error(): string {
    return this.popup.error(this.form.controls.amount, AMOUNT_WORDS);
  }

  /** @param confirmed true once the user said "Save anyway" for a closed month (R31 v13.3). */
  protected save(confirmed = false): void {
    if (!this.popup.check(this.form) || !this.entry.id) return;
    const amount = amountOf(this.form.getRawValue().amount)!;
    // R31 v13.3 (owner Q9): a higher regular amount in a closed month = lower savings → ask first.
    const effect = closedMonthSavingsEffect(this.entry.month, this.entry.amount - amount, currentMonth());
    if (effect && !confirmed) {
      ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: effect, confirmText: 'Save anyway', destructive: false })
        .subscribe((ok) => ok && this.save(true));
      return;
    }
    this.popup.send(this.planService.updateEntry(this.entry.id, { amount }, skipErrorSnackbar()), this.form, (entry) => {
      this.notification.success(`${entry.name} updated for ${monthLabel(this.entry.month)}`);
      this.popup.finish(entry);
    });
  }
}
