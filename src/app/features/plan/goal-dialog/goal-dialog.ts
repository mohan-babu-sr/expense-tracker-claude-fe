import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Savings, SavingsGoal } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { currentMonth, monthLabel } from '../../../shared/utils/date.utils';
import { amountOf, amountOptional, amountSum, isZero } from '../../../shared/utils/expense-validators';
import { saveOnce } from '../../../shared/utils/save-once';
import { savePerMonth } from '../goal-pace';
import { goalsChanged } from '../goals-changed';

export interface GoalDialogData {
  goal: SavingsGoal | null;
  /** Money that isn't in a goal yet. */
  pot: number;
}

/**
 * Add or edit a savings goal (R37 AC1, R127; v24.0 look: R119): what for, target, optional month, the money in it. A month that has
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
  private readonly once = saveOnce();
  private readonly changed = goalsChanged();
  protected readonly isEdit = !!this.data.goal;
  private readonly had = this.data.goal?.saved ?? 0;
  /** The most this goal can hold: what it has, and what isn't in a goal. */
  private readonly most = Math.round((this.had + Math.max(0, this.data.pot)) * 100) / 100;
  protected readonly thisMonth = currentMonth();

  protected readonly form = inject(FormBuilder).group({
    name: [this.data.goal?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(40)]],
    target: [String(this.data.goal?.target ?? ''), amountSum],
    targetMonth: [this.data.goal?.targetMonth ?? (null as string | null)],
    saved: [this.had ? String(this.had) : '', (c: AbstractControl<string | null>) => this.wrong(c)],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly month = computed(() => {
    const m = this.value().targetMonth;
    return m ? `${monthLabel(m, 'short')}${m < this.thisMonth ? ' (passed)' : ''}` : '';
  });
  private readonly saved = computed(() => amountOf(this.value().saved) ?? 0);
  protected readonly left = computed(() => Math.round((this.data.pot + this.had - this.saved()) * 100) / 100);
  /** The same sum as on the Savings page. */
  protected readonly perMonth = computed(() => {
    const target = amountOf(this.value().target);
    return target === null ? null : savePerMonth(target, this.saved(), this.value().targetMonth ?? null);
  });

  static open(forms: FormWindow, data: GoalDialogData): Observable<Savings | 'delete' | undefined> {
    return forms.open<GoalDialog, GoalDialogData, Savings | 'delete'>(GoalDialog, { data, label: data.goal ? 'Edit goal' : 'Add goal', start: data.goal ? undefined : 'amount' });
  }

  private wrong(c: AbstractControl<string | null>) {
    if (!c.value || isZero(c.value)) return null;
    const saved = amountOf(c.value) ?? 0;
    // Unchanged is never wrong, also when the goals hold more than was saved.
    return amountOptional(c) ?? (saved !== this.had && saved > this.most ? { most: true } : null);
  }

  protected error(field: 'name' | 'target' | 'targetMonth' | 'saved'): string {
    const words = {
      name: { required: 'Say what it is for', pattern: 'Say what it is for', else: 'At most 40 characters' },
      target: { ...AMOUNT_WORDS, required: 'Enter the target', min: 'Target must be greater than 0' },
      targetMonth: {},
      saved: { ...AMOUNT_WORDS, most: `At most ${rupees(this.most)}` },
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const v = this.form.getRawValue();
    const target = amountOf(v.target)!;
    const saved = amountOf(v.saved) ?? 0;
    if (saved > target && saved !== this.had) return this.form.controls.saved.setErrors({ server: 'More than the target' });
    const input = { name: v.name!.trim(), target, targetMonth: v.targetMonth ?? null };
    const goal = this.data.goal;
    this.popup.send(
      goal
        ? this.planService.updateGoal(goal.id, saved === this.had ? input : { ...input, saved, from: this.had }, skipErrorSnackbar())
        : this.planService.addGoal({ ...input, saved }, this.once.id, skipErrorSnackbar()),
      this.form,
      (savings) => {
        this.notification.success(this.isEdit ? 'Goal saved' : 'Goal added');
        this.popup.finish(savings);
      },
      (err) => {
        this.once.failed(err);
        return this.changed(err, this.popup);
      },
    );
  }
}
