import { Component, computed, inject, input, output } from '@angular/core';
import { ExpenseFilterService } from '../expense-filter.service';
import { FilterGroups } from '../filter-groups';

/**
 * The filters that don't fit the laptop's one-row bar (v18.0, R85): Label, Payment, Paid by, Counted — and Category on a
 * narrow bar.
 */
@Component({
  selector: 'app-filter-panel',
  standalone: false,
  templateUrl: './filter-panel.html',
  styleUrl: './filter-panel.scss',
})
export class FilterPanel {
  private readonly service = inject(ExpenseFilterService);
  protected readonly filters = inject(FilterGroups);

  readonly withCategories = input(false);
  readonly done = output();

  protected readonly title = computed(() => (this.withCategories() ? 'Filters' : 'More filters'));
  protected readonly groups = computed(() => this.filters.groups().filter((g) => this.withCategories() || g.id !== 'category'));
  protected readonly canClear = computed(() => this.groups().some((g) => g.chosen.length));

  protected clear(): void {
    this.service.clearPanel(this.withCategories());
  }
}
