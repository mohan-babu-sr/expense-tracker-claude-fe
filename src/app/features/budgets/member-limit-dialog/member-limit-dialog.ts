import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { Observable } from 'rxjs';
import { BudgetService } from '../../../core/services/budget.service';
import { AMOUNT_WORDS } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { MemberBudget } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { LimitForm, LimitFormData, LimitFormResult } from '../limit-form';

export interface MemberLimitDialogData extends LimitFormData {
  member: MemberBudget;
  /** True when the member is the signed-in owner (title says "your"). */
  isMe: boolean;
}

/**
 * Set / change / remove one member's limit, from the month on or for that month only (R15 AC1, v19.6 R104 AC1; v24.0 look: R119).
 * Owner only: the page shows the button only to the owner, and the API answers 403 to anyone else (R15 AC5).
 * It is always the limit the owner set, never the one with this month's transfers (v19.0, R98 AC4).
 */
@Component({
  selector: 'app-member-limit-dialog',
  standalone: false,
  templateUrl: './member-limit-dialog.html',
})
export class MemberLimitDialog extends LimitForm<MemberLimitDialogData> {
  private readonly budgetService = inject(BudgetService);

  protected readonly member = this.data.member;
  protected readonly title = MemberLimitDialog.titleOf(this.data);
  protected readonly canRemove = !this.finished && this.member.baseLimit !== null;

  protected readonly form = inject(FormBuilder).group({ limit: [String(this.member.baseLimit ?? ''), amountSum] });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly amount = computed(() => amountOf(this.value().limit) ?? 0);
  protected readonly saveLabel = computed(() => (this.amount() ? `Save ${rupees(this.amount())}` : 'Save'));

  private static titleOf({ isMe, member }: MemberLimitDialogData): string {
    return isMe ? 'Your limit' : `Limit for ${member.user.name}`;
  }

  static open(forms: FormWindow, data: MemberLimitDialogData): Observable<LimitFormResult | undefined> {
    return forms.open<MemberLimitDialog, MemberLimitDialogData, LimitFormResult>(MemberLimitDialog, { data, label: this.titleOf(data), start: 'amount' });
  }

  protected error(): string {
    return this.popup.error(this.form.controls.limit, AMOUNT_WORDS);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    this.saveAmount(this.member.user.name, this.amount(), () => this.put(this.amount()));
  }

  protected remove(): void {
    const { baseLimit, normal } = this.member;
    if (baseLimit !== null) this.removeAmount(baseLimit, normal, this.put(null));
  }

  private put(limit: number | null): Observable<MemberBudget> {
    return this.budgetService.setMemberLimit(this.member.user.id, limit, this.month, this.months());
  }
}
