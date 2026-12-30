import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Savings } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { dayLabel, todayIso } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { saveOnce } from '../../../shared/utils/save-once';

export interface WithdrawalDialogData {
  /** Current overall savings. */
  overall: number;
}

/**
 * Take money out of savings (R19 AC5; v24.0 look: R119): amount, reason, date (not in the future), and what is left after it.
 * More than the overall savings is refused by the server (409 → "Only ₹X saved" under the amount).
 * Closes with the updated savings.
 */
@Component({
  selector: 'app-withdrawal-dialog',
  standalone: false,
  templateUrl: './withdrawal-dialog.html',
})
export class WithdrawalDialog {
  protected readonly overall = popupData<WithdrawalDialogData>().overall;
  protected readonly popup = formPopup<Savings>();
  private readonly once = saveOnce();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);

  protected readonly form = inject(FormBuilder).group({
    amount: ['', amountSum],
    date: [todayIso(), Validators.required],
    reason: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly amount = computed(() => amountOf(this.value().amount));
  protected readonly after = computed(() => this.overall - (this.amount() ?? 0));
  protected readonly date = computed(() => dayLabel(this.value().date!));
  protected readonly saveLabel = computed(() => (this.amount() === null ? 'Withdraw' : `Withdraw ${rupees(this.amount()!)}`));

  static open(forms: FormWindow, data: WithdrawalDialogData): Observable<Savings | undefined> {
    return forms.open<WithdrawalDialog, WithdrawalDialogData, Savings>(WithdrawalDialog, { data, label: 'Withdraw from savings', start: 'amount' });
  }

  protected error(field: keyof typeof this.form.controls): string {
    const words = {
      amount: AMOUNT_WORDS,
      date: { else: 'Choose a day' },
      reason: { required: 'Reason is required', pattern: 'Reason is required', else: 'At most 100 characters' },
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const v = this.form.getRawValue();
    this.popup.send(
      this.planService.withdraw({ amount: amountOf(v.amount)!, date: v.date!, reason: v.reason!.trim() }, this.once.id, skipErrorSnackbar()),
      this.form,
      (savings) => {
        this.notification.success('Withdrawal recorded');
        this.popup.finish(savings);
      },
      (err) => this.once.failed(err),
    );
  }
}
