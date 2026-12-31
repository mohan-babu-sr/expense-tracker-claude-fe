import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormControl, FormGroup } from '@angular/forms';
import { Observable, map } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Savings, SavingsGoal } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { amountOf, amountOptional, isZero } from '../../../shared/utils/expense-validators';
import { goalsChanged } from '../goals-changed';

const paise = (n: number) => Math.round(n * 100) / 100;

/**
 * Money that isn't in a goal yet: how much goes into each (v26.2, R127 AC2). With more in the goals than was saved it is the other way
 * round (AC3): the amount in each goal, to be lowered. Closes with the updated savings.
 */
@Component({
  selector: 'app-share-out-sheet',
  standalone: false,
  templateUrl: './share-out-sheet.html',
})
export class ShareOutSheet {
  private readonly savings = popupData<Savings>();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly changed = goalsChanged();
  protected readonly popup = formPopup<Savings>();

  /** Too much in the goals. */
  protected readonly over = this.savings.pot < 0;
  protected readonly goals = this.over ? this.savings.goals.filter((g) => g.saved > 0) : this.savings.goals.filter((g) => g.saved < g.target);
  protected readonly amounts = new FormArray<FormControl<string | null>>(this.goals.map((g) => new FormControl(this.over ? String(g.saved) : '', (c) => this.wrong(g, c))));
  protected readonly form = new FormGroup({ pot: new FormControl(String(Math.abs(this.savings.pot))), amounts: this.amounts }, () => (this.left() < 0 ? { left: true } : null));
  private readonly value = toSignal(this.amounts.valueChanges.pipe(map(() => this.left())), { initialValue: this.savings.pot });

  protected readonly rest = computed(() => {
    const left = this.value();
    if (this.over) return left < 0 ? { label: 'Still too much', value: rupees(-left), bad: true } : { label: 'Not in a goal', value: rupees(left), bad: false };
    return left < 0 ? { label: 'More than there is', value: rupees(-left), bad: true } : { label: 'Left over', value: rupees(left), bad: false };
  });

  /** "As last time": the same amounts, as long as there is enough. */
  protected readonly last = !this.over && this.goals.some((g) => (g.lastAdd ?? 0) > 0);

  static open(forms: FormWindow, savings: Savings): Observable<Savings | undefined> {
    return forms.open<ShareOutSheet, Savings, Savings>(ShareOutSheet, { data: savings, label: 'Share it out' });
  }

  private wrong(goal: SavingsGoal, c: AbstractControl<string | null>) {
    if (!c.value || isZero(c.value)) return null;
    const most = this.over ? goal.saved : paise(goal.target - goal.saved);
    return amountOptional(c) ?? (amountOf(c.value)! > most ? { most: true } : null);
  }

  /** Not in a goal after this. */
  private left(): number {
    const typed = this.amounts.controls.reduce((sum, c) => sum + (amountOf(c.value) ?? 0), 0);
    return paise(this.over ? this.savings.overall - typed : this.savings.pot - typed);
  }

  protected need = (g: SavingsGoal) => (this.over ? '' : `${rupees(paise(g.target - g.saved))} to go`);

  protected error(i: number): string {
    const g = this.goals[i]!;
    return this.popup.error(this.amounts.at(i), { ...AMOUNT_WORDS, most: this.over ? `At most ${rupees(g.saved)}` : `It needs only ${rupees(paise(g.target - g.saved))}` });
  }

  protected asLast(): void {
    let left = this.savings.pot;
    this.goals.forEach((g, i) => {
      const add = Math.max(0, Math.min(g.lastAdd ?? 0, paise(g.target - g.saved), left));
      left = paise(left - add);
      this.amounts.at(i).setValue(add ? String(add) : '');
      this.amounts.at(i).markAsDirty();
    });
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const goals = this.goals
      .map((g, i) => ({ id: g.id, from: g.saved, to: paise((this.over ? 0 : g.saved) + (amountOf(this.amounts.at(i).value) ?? 0)) }))
      .filter((g) => g.from !== g.to);
    if (!goals.length) return this.popup.close();
    this.popup.send(
      this.planService.setGoalAmounts(goals, !this.over, skipErrorSnackbar()),
      this.form,
      (savings) => {
        this.notification.success(this.over ? 'Goals corrected' : 'Savings shared out');
        this.popup.finish(savings);
      },
      (err: HttpErrorResponse) => this.changed(err, this.popup),
    );
  }
}
