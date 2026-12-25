import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';
import { BudgetService } from '../../../core/services/budget.service';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { Budget, BudgetStatus, Category } from '../../../shared/models';
import { maxAmount, twoDecimals } from '../../../shared/utils/validators';
import { LimitForm, LimitFormData, LimitFormResult, limitAmountError } from '../limit-form';

export interface BudgetDialogData extends LimitFormData {
  /** Editing this budget; absent = adding a new one. */
  existing?: BudgetStatus;
  categories: Category[];
  /** Categories that have a budget in this month: not offered again when adding. */
  budgetedCategoryIds: string[];
}

/**
 * Set / change / remove a category budget, from the month on or for that month only (R8 AC1, v19.6 R104 AC1). Owner only (R15 AC5).
 * v3: no "Overall" option: the overall budget is the sum of the member limits (R15 AC3).
 */
@Component({
  selector: 'app-budget-dialog',
  standalone: false,
  templateUrl: './budget-dialog.html',
  styleUrl: './budget-dialog.scss',
})
export class BudgetDialog extends LimitForm<BudgetDialogData> {
  private readonly budgetService = inject(BudgetService);

  protected readonly existing = this.data.existing;
  /** What the later months have; undefined for a new one: the category may still have a budget from next month on. */
  protected readonly later = this.existing?.normal;
  protected readonly title = BudgetDialog.titleOf(this.data);
  protected readonly canRemove = !this.finished && !!this.existing;

  private readonly existingTarget = this.existing?.category?.id ?? '';

  protected readonly form = inject(FormBuilder).group({
    // Target can't be changed while editing: remove and add instead.
    target: [{ value: this.existingTarget, disabled: !!this.existing }, Validators.required],
    amount: [this.existing?.budget ?? (null as number | null), [Validators.required, Validators.min(0.01), maxAmount, twoDecimals]],
  });
  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly amount = computed(() => Number(this.value().amount) || 0);

  protected readonly categoryOptions = this.data.categories.filter((c) => !this.data.budgetedCategoryIds.includes(c.id));
  protected readonly nothingLeft = !this.existing && this.categoryOptions.length === 0;

  private static titleOf({ existing }: BudgetDialogData): string {
    return existing ? `Budget for ${existing.category!.name}` : 'Set budget';
  }

  static open(popups: ResponsiveDialogService, data: BudgetDialogData): Observable<LimitFormResult | undefined> {
    return popups.open<BudgetDialog, BudgetDialogData, LimitFormResult>(BudgetDialog, {
      data,
      label: this.titleOf(data),
      labelledBy: 'budget-form-title',
      autoFocus: data.existing ? 'input' : 'first-tabbable',
      sheetAutoFocus: 'dialog',
    });
  }

  protected amountError(): string {
    return limitAmountError(this.form.controls.amount.errors, 'Budget');
  }

  protected save(): void {
    if (this.form.invalid || this.busy()) return;
    const id = this.form.getRawValue().target!;
    const name = this.data.categories.find((c) => c.id === id)?.name ?? this.existing?.category?.name ?? 'this category';
    this.saveAmount(name, this.amount(), () => this.put(id, this.amount()));
  }

  protected remove(): void {
    if (!this.existing || this.busy()) return;
    this.removeAmount(this.existing.budget, this.existing.normal, this.put(this.existingTarget, null));
  }

  private put(categoryId: string, amount: number | null): Observable<Budget | null> {
    return this.budgetService.save({ categoryId, amount, month: this.month, months: this.months() });
  }
}
