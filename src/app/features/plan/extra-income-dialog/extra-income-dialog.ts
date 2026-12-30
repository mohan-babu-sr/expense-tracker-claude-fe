import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { EXTRA_INCOME_SOURCES } from '../../../shared/constants';
import { ExtraIncomeSource, Savings } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { dayLabel, todayIso } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { saveOnce } from '../../../shared/utils/save-once';

export interface ExtraIncomeDialogData {
  /** 'YYYY-MM' — the earliest month allowed (R20 AC1: no "opening balance" before the plan). */
  planStartMonth: string;
}

/**
 * Add money that isn't salary — parents, bonus, gift, other (R20 AC1; v24.0 look: R119). It goes straight into overall savings and
 * leaves the month's salary/planned/actual numbers alone (R20 AC2). Closes with the updated savings.
 */
@Component({
  selector: 'app-extra-income-dialog',
  standalone: false,
  templateUrl: './extra-income-dialog.html',
})
export class ExtraIncomeDialog {
  protected readonly from = `${popupData<ExtraIncomeDialogData>().planStartMonth}-01`;
  protected readonly popup = formPopup<Savings>();
  private readonly once = saveOnce();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  protected readonly sources = EXTRA_INCOME_SOURCES.map((s) => ({ ...s, id: s.value }));

  protected readonly form = inject(FormBuilder).group({
    amount: ['', amountSum],
    date: [todayIso(), Validators.required],
    source: [null as ExtraIncomeSource | null, Validators.required],
    note: ['', Validators.maxLength(100)],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly date = computed(() => dayLabel(this.value().date!));
  protected readonly saveLabel = computed(() => {
    const amount = amountOf(this.value().amount);
    return amount === null ? 'Add to savings' : `Add ${rupees(amount)} to savings`;
  });

  static open(forms: FormWindow, data: ExtraIncomeDialogData): Observable<Savings | undefined> {
    return forms.open<ExtraIncomeDialog, ExtraIncomeDialogData, Savings>(ExtraIncomeDialog, { data, label: 'Add extra income', start: 'amount' });
  }

  protected error(field: keyof typeof this.form.controls): string {
    const words = { amount: AMOUNT_WORDS, date: { else: 'Choose a day' }, source: { else: 'Choose where it is from' }, note: { else: 'At most 100 characters' } };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected setSource(id: string): void {
    this.form.controls.source.setValue(id as ExtraIncomeSource);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const v = this.form.getRawValue();
    this.popup.send(
      this.planService.addExtraIncome(
        { amount: amountOf(v.amount)!, date: v.date!, source: v.source!, note: v.note?.trim() || null },
        this.once.id,
        skipErrorSnackbar(),
      ),
      this.form,
      (savings) => {
        this.notification.success('Added to savings');
        this.popup.finish(savings);
      },
      (err) => this.once.failed(err),
    );
  }
}
