import { Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatChipListboxChange } from '@angular/material/chips';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { LabelService } from '../../../core/services/label.service';
import { PAYMENT_METHODS } from '../../../shared/constants';
import { ExpenseFilterService, defaultFilter } from '../expense-filter.service';

/** The "Any" / "Everyone" chip. A word, not null: a chip without a value falls back to its text. */
const ANY = 'any';

/**
 * The filters that don't fit the laptop's one-row bar (v18.0, R85): Label, Payment, Paid by, Counted — and Category on a
 * narrow bar. Like the bar it writes every choice straight to ExpenseFilterService, so there is no Apply.
 */
@Component({
  selector: 'app-filter-panel',
  standalone: false,
  templateUrl: './filter-panel.html',
  styleUrl: './filter-panel.scss',
})
export class FilterPanel {
  private readonly filters = inject(ExpenseFilterService);
  private readonly group = inject(GroupService);

  readonly withCategories = input(false);
  readonly done = output();

  protected readonly ANY = ANY;
  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly members = this.group.members;
  protected readonly labels = inject(LabelService).labels;
  protected readonly showCounted = computed(() => !!this.group.excludedCategoryId());
  protected readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  protected readonly filter = toSignal(this.filters.filter$, { initialValue: defaultFilter() });
  protected readonly canClear = computed(() => {
    const f = this.filter();
    return !!(f.paymentMethod || f.userId || f.counted || f.labelId || (this.withCategories() && f.categoryIds?.length));
  });

  protected setCategories(e: MatChipListboxChange): void {
    this.filters.setCategories(e.value ?? []);
  }

  protected setPayment(e: MatChipListboxChange): void {
    this.filters.setPaymentMethod(this.picked(e, ANY));
  }

  protected setUser(e: MatChipListboxChange): void {
    this.filters.setUser(this.picked(e, ANY));
  }

  protected setLabel(e: MatChipListboxChange): void {
    this.filters.setLabel(this.picked(e, ANY));
  }

  protected setCounted(e: MatChipListboxChange): void {
    this.filters.setCounted(this.picked(e, 'all') ?? 'all');
  }

  protected clear(): void {
    this.filters.clearPanel(this.withCategories());
  }

  /**
   * Clicking the chosen chip again un-chooses it (Material gives undefined) — that means "any", and the "any" chip must
   * then look chosen even when the filter itself didn't change (so the [value] binding has nothing new to write).
   */
  private picked(e: MatChipListboxChange, any: string) {
    if (e.value === undefined) e.source.value = any;
    return e.value === any ? undefined : e.value;
  }
}
