import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { BudgetService } from '../../../core/services/budget.service';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { MemberBudget } from '../../../shared/models';
import { maxAmount, twoDecimals } from '../../../shared/utils/validators';
import { LimitForm, LimitFormData, LimitFormResult, limitAmountError } from '../limit-form';

export interface MemberLimitDialogData extends LimitFormData {
  member: MemberBudget;
  /** True when the member is the signed-in owner (title says "your"). */
  isMe: boolean;
}

/**
 * Set / change / remove one member's limit, from the month on or for that month only (R15 AC1, v19.6 R104 AC1). Owner only: the page
 * shows the button only to the owner, and the API answers 403 to anyone else (R15 AC5).
 * It is always the limit the owner set, never the one with this month's transfers (v19.0, R98 AC4).
 */
@Component({
  selector: 'app-member-limit-dialog',
  standalone: false,
  templateUrl: './member-limit-dialog.html',
  styleUrl: './member-limit-dialog.scss',
})
export class MemberLimitDialog extends LimitForm<MemberLimitDialogData> {
  private readonly budgetService = inject(BudgetService);

  protected readonly title = MemberLimitDialog.titleOf(this.data);
  protected readonly canRemove = !this.finished && this.data.member.baseLimit !== null;

  protected readonly form = inject(FormBuilder).group({
    limit: [this.data.member.baseLimit, [Validators.required, Validators.min(0.01), maxAmount, twoDecimals]],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly amount = computed(() => Number(this.value().limit) || 0);

  private static titleOf({ isMe, member }: MemberLimitDialogData): string {
    return isMe ? 'Your limit' : `Limit for ${member.user.name}`;
  }

  static open(popups: ResponsiveDialogService, data: MemberLimitDialogData): Observable<LimitFormResult | undefined> {
    return popups.open<MemberLimitDialog, MemberLimitDialogData, LimitFormResult>(MemberLimitDialog, {
      data,
      label: this.titleOf(data),
      labelledBy: 'limit-form-title',
      autoFocus: 'input',
      sheetAutoFocus: 'dialog',
    });
  }

  protected limitError(): string {
    return limitAmountError(this.form.controls.limit.errors, 'Limit');
  }

  protected save(): void {
    if (this.form.invalid || this.busy()) return;
    this.saveAmount(this.data.member.user.name, this.amount(), () => this.put(this.amount()));
  }

  protected remove(): void {
    const { baseLimit, normal } = this.data.member;
    if (baseLimit === null || this.busy()) return;
    this.removeAmount(baseLimit, normal, this.put(null));
  }

  private put(limit: number | null): Observable<MemberBudget> {
    return this.budgetService.setMemberLimit(this.data.member.user.id, limit, this.month, this.months());
  }
}
