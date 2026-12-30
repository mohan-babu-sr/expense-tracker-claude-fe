import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Savings, SavingsGoal } from '../../../shared/models';
import { currentMonth, monthLabel } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { savePerMonth } from '../goal-pace';

export interface GoalDialogData {
  goal: SavingsGoal | null;
  /** What the group has saved so far. */
  overall: number;
}

/**
 * Set or edit the group's one savings goal (R37 AC1; v24.0 look: R119): what for, target, optional month. A month that has
 * passed stays while it isn't changed. Closes with the updated savings, or 'delete' (the tab asks and deletes).
 */
@Component({
  selector: 'app-goal-dialog',
  standalone: false,
  templateUrl: './goal-dialog.html',
})
export class GoalDialog {
  private readonly data = popupData<GoalDialogData>();
  protected readonly popup = formPopup<Savings | 'delete'>();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  protected readonly isEdit = !!this.data.goal;
  protected readonly thisMonth = currentMonth();

  protected readonly form = inject(FormBuilder).group({
    name: [this.data.goal?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(40)]],
    target: [String(this.data.goal?.target ?? ''), amountSum],
    targetMonth: [this.data.goal?.targetMonth ?? (null as string | null)],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly month = computed(() => {
    const m = this.value().targetMonth;
    return m ? `${monthLabel(m, 'short')}${m < this.thisMonth ? ' (passed)' : ''}` : '';
  });
  /** The same sum as on the Savings page. */
  protected readonly perMonth = computed(() => {
    const target = amountOf(this.value().target);
    return target === null ? null : savePerMonth(target, this.data.overall, this.value().targetMonth ?? null);
  });

  static open(forms: FormWindow, data: GoalDialogData): Observable<Savings | 'delete' | undefined> {
    return forms.open<GoalDialog, GoalDialogData, Savings | 'delete'>(GoalDialog, { data, label: 'Savings goal', start: data.goal ? undefined : 'amount' });
  }

  protected error(field: 'name' | 'target' | 'targetMonth'): string {
    const words = {
      name: { required: 'Say what it is for', pattern: 'Say what it is for', else: 'At most 40 characters' },
      target: { ...AMOUNT_WORDS, required: 'Enter the target', min: 'Target must be greater than 0' },
      targetMonth: {},
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const v = this.form.getRawValue();
    this.popup.send(
      this.planService.setGoal({ name: v.name!.trim(), target: amountOf(v.target)!, targetMonth: v.targetMonth ?? null }, skipErrorSnackbar()),
      this.form,
      (savings) => {
        this.notification.success(this.isEdit ? 'Goal updated' : 'Goal set');
        this.popup.finish(savings);
      },
    );
  }
}
