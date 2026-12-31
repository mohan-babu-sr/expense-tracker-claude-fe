import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { ChoiceTile } from '../../../shared/components/choice-tiles/choice-tiles';
import { Savings, SavingsGoal } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { dayLabel, todayIso } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { saveOnce } from '../../../shared/utils/save-once';

export interface WithdrawalDialogData {
  savings: Savings;
  /** "Use it": this goal, with everything in it (v26.2, R127 AC5). */
  use?: SavingsGoal;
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
  private readonly data = popupData<WithdrawalDialogData>();
  private readonly savings = this.data.savings;
  protected readonly overall = this.savings.overall;
  protected readonly use = this.data.use;
  protected readonly popup = formPopup<Savings>();
  private readonly once = saveOnce();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);

  protected readonly form = inject(FormBuilder).group({
    amount: [this.use ? String(this.use.saved) : '', amountSum],
    date: [todayIso(), Validators.required],
    reason: [this.use?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    /** '' = money that isn't in a goal. */
    from: [this.use?.id ?? (this.savings.pot > 0 ? '' : (this.savings.goals.find((g) => g.saved > 0)?.id ?? ''))],
    finish: new FormControl(!!this.use, { nonNullable: true }),
  });
  // v26.2 (R127 AC4): where the money comes from.
  protected readonly tiles: ChoiceTile[] = [
    { id: '', label: 'Not in a goal yet', icon: 'savings', sub: rupees(Math.max(0, this.savings.pot)), off: this.savings.pot <= 0 && this.savings.goals.length > 0 },
    ...this.savings.goals.map((g) => ({ id: g.id, label: g.name, icon: 'flag', sub: rupees(g.saved), off: g.saved <= 0 })),
  ];
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly amount = computed(() => amountOf(this.value().amount));
  protected readonly after = computed(() => this.overall - (this.amount() ?? 0));
  protected readonly goal = computed(() => this.savings.goals.find((g) => g.id === this.value().from) ?? null);
  protected readonly from = computed(() => this.goal()?.name ?? 'Not in a goal yet');
  /** What stays in the goal, or goes back when it is finished. */
  protected readonly inGoal = computed(() => {
    const goal = this.goal();
    if (!goal) return null;
    const left = Math.round((goal.saved - (this.amount() ?? 0)) * 100) / 100;
    return { left, label: this.value().finish && left > 0 ? 'Back to “not in a goal yet”' : `In ${goal.name} after this` };
  });
  protected readonly date = computed(() => dayLabel(this.value().date!));
  protected readonly saveLabel = computed(() => (this.amount() === null ? 'Withdraw' : `Withdraw ${rupees(this.amount()!)}`));

  static open(forms: FormWindow, data: WithdrawalDialogData): Observable<Savings | undefined> {
    return forms.open<WithdrawalDialog, WithdrawalDialogData, Savings>(WithdrawalDialog, { data, label: 'Withdraw from savings', start: data.use ? undefined : 'amount' });
  }

  protected error(field: 'amount' | 'date' | 'reason'): string {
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
      this.planService.withdraw({ amount: amountOf(v.amount)!, date: v.date!, reason: v.reason!.trim(), goalId: v.from || null, finish: !!v.from && v.finish }, this.once.id, skipErrorSnackbar()),
      this.form,
      (savings) => {
        this.notification.success('Withdrawal recorded');
        this.popup.finish(savings);
      },
      (err) => this.once.failed(err),
    );
  }
}
