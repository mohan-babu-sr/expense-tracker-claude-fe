import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CardService } from '../../core/services/card.service';
import { CategoryService } from '../../core/services/category.service';
import { GroupService } from '../../core/services/group.service';
import { LabelService } from '../../core/services/label.service';
import { PAYMENT_METHODS } from '../../shared/constants';
import { CountedFilter } from '../../shared/models';
import { cardLine } from '../../shared/utils/card-text';
import { payKey } from '../../shared/utils/payment-key';
import { ExpenseFilterService, defaultFilter } from './expense-filter.service';

export type FilterGroupId = 'category' | 'label' | 'payment' | 'user' | 'counted';

export interface FilterGroup {
  id: FilterGroupId;
  label: string;
  icon: string;
  /** What an unset filter is called; also its first pill ("Any"). */
  any: string;
  options: { id: string; label: string; avatar?: boolean }[];
  /** Ids of the chosen ones; empty = any. */
  chosen: string[];
}

/**
 * The filters besides month and search (v18.0, R85; v24.0, design §78.6), for the phone's sheet and the laptop's panel. A choice works
 * at once, so there is no Apply: the button says how many expenses the list behind it now has. Provided by the bar and by the sheet.
 */
@Injectable()
export class FilterGroups {
  private readonly filters = inject(ExpenseFilterService);
  private readonly group = inject(GroupService);
  private readonly cards = inject(CardService);
  private readonly labelService = inject(LabelService);
  readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  readonly filter = toSignal(this.filters.filter$, { initialValue: defaultFilter() });

  readonly groups = computed<FilterGroup[]>(() => {
    const f = this.filter();
    const groups: FilterGroup[] = [
      { id: 'category', label: 'Category', icon: 'category', any: 'Any', options: this.categories().map((c) => ({ id: c.id, label: c.name })), chosen: f.categoryIds ?? [] },
      { id: 'label', label: 'Label', icon: 'label', any: 'Any', options: this.labelService.labels().map((l) => ({ id: l.id, label: l.name })), chosen: f.labelId ? [f.labelId] : [] },
      { id: 'payment', label: 'Payment', icon: 'payments', any: 'Any', options: this.payments(), chosen: f.paymentMethod ? [payKey(f.paymentMethod, f.cardId)] : [] },
      { id: 'user', label: 'Paid by', icon: 'group', any: 'Everyone', options: this.group.members().map((m) => ({ id: m.id, label: m.name, avatar: true })), chosen: f.userId ? [f.userId] : [] },
      { id: 'counted', label: 'Counted in totals', icon: 'functions', any: 'All', options: [{ id: 'yes', label: 'Counted' }, { id: 'no', label: 'Not counted' }], chosen: f.counted ? [f.counted] : [] },
    ];
    // Label: only when there are labels (R114 AC6). Counted: only while a category is left out of totals (R42 AC6).
    return groups.filter((g) => (g.id === 'label' ? !!g.options.length : g.id === 'counted' ? !!this.group.excludedCategoryId() : true));
  });

  /** v26.0 (R122 AC7): my cards and those I may use come right after Card, which means any card. */
  private readonly payments = computed(() =>
    PAYMENT_METHODS.flatMap((p) => [{ id: p.value as string, label: p.label }, ...(p.value === 'Card' ? this.cards.choices().map((c) => ({ id: payKey('Card', c.id), label: cardLine(c) })) : [])]),
  );

  /** "Show 14 expenses": the list behind it. */
  readonly showLabel = computed(() => {
    const n = this.filters.found();
    return n === null ? 'Show expenses' : n === 0 ? 'No expenses' : n === 1 ? 'Show 1 expense' : `Show ${n.toLocaleString('en-IN')} expenses`;
  });

  constructor() {
    this.labelService.refresh().subscribe({ error: () => undefined });
  }

  choose(id: FilterGroupId, chosen: string[]): void {
    const one = chosen[0];
    if (id === 'category') this.filters.setCategories(chosen);
    else if (id === 'label') this.filters.setLabel(one);
    else if (id === 'payment') this.filters.setPayment(one);
    else if (id === 'user') this.filters.setUser(one);
    else this.filters.setCounted((one as CountedFilter | undefined) ?? 'all');
  }

  /** "Food, Groceries", "" for any. */
  names(g: FilterGroup): string {
    return g.chosen.map((id) => g.options.find((o) => o.id === id)?.label ?? (g.id === 'user' ? 'Former member' : g.id === 'payment' ? 'Card' : g.label)).join(', ');
  }
}
