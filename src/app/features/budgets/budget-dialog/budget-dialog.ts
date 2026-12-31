import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';
import { BudgetService } from '../../../core/services/budget.service';
import { AMOUNT_WORDS } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Budget, BudgetStatus, Category } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { LimitForm, LimitFormData, LimitFormResult } from '../limit-form';

export interface BudgetDialogData extends LimitFormData {
  /** Editing this budget; absent = adding a new one. */
  existing?: BudgetStatus;
  /** Chosen already when adding (the recap's idea, v25.0). */
  categoryId?: string;
  categories: Category[];
  /** Categories that have a budget in this month: not offered again when adding. */
  budgetedCategoryIds: string[];
}

/**
 * Set / change / remove a category budget, from the month on or for that month only (R8 AC1, v19.6 R104 AC1; v24.0 look: R119).
 * Owner only (R15 AC5). v3: no "Overall" option: the overall budget is the sum of the member limits (R15 AC3).
 */
@Component({
  selector: 'app-budget-dialog',
  standalone: false,
  templateUrl: './budget-dialog.html',
})
export class BudgetDialog extends LimitForm<BudgetDialogData> {
  private readonly budgetService = inject(BudgetService);

  protected readonly existing = this.data.existing;
  /** What the later months have; undefined for a new one: the category may still have a budget from next month on. */
  protected readonly later = this.existing?.normal;
  protected readonly title = BudgetDialog.titleOf(this.data);
  protected readonly canRemove = !this.finished && !!this.existing;

  protected readonly form = inject(FormBuilder).group({
    // Target can't be changed while editing: remove and add instead.
    target: [this.existing?.category?.id ?? this.data.categoryId ?? '', Validators.required],
    amount: [String(this.existing?.budget ?? ''), amountSum],
  });
  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly amount = computed(() => amountOf(this.value().amount) ?? 0);
  protected readonly category = computed(() => this.existing?.category ?? this.data.categories.find((c) => c.id === this.value().target));
  protected readonly saveLabel = computed(() => (this.amount() ? `Save ${rupees(this.amount())}` : 'Save'));

  protected readonly categoryOptions = this.data.categories.filter((c) => !this.data.budgetedCategoryIds.includes(c.id));
  protected readonly nothingLeft = !this.existing && this.categoryOptions.length === 0;

  private static titleOf({ existing }: BudgetDialogData): string {
    return existing ? `${existing.category!.name} budget` : 'Set budget';
  }

  static open(forms: FormWindow, data: BudgetDialogData): Observable<LimitFormResult | undefined> {
    return forms.open<BudgetDialog, BudgetDialogData, LimitFormResult>(BudgetDialog, { data, label: this.titleOf(data), start: 'amount' });
  }

  protected error(field: 'target' | 'amount'): string {
    return this.popup.error(this.form.controls[field], field === 'target' ? { else: 'Choose one' } : AMOUNT_WORDS);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const { id, name } = this.category()!;
    this.saveAmount(name, this.amount(), () => this.put(id, this.amount()));
  }

  protected remove(): void {
    if (!this.existing) return;
    this.removeAmount(this.existing.budget, this.existing.normal, this.put(this.existing.category!.id, null));
  }

  private put(categoryId: string, amount: number | null): Observable<Budget | null> {
    return this.budgetService.save({ categoryId, amount, month: this.month, months: this.months() });
  }
}
