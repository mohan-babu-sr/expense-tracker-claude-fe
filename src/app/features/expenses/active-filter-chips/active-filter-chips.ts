import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../core/services/auth.service';
import { CardService } from '../../../core/services/card.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { LabelService } from '../../../core/services/label.service';
import { PAYMENT_METHOD_MAP } from '../../../shared/constants';
import { currentMonth, fromIsoDate, monthToDate } from '../../../shared/utils/date.utils';
import { cardLine } from '../../../shared/utils/card-text';
import { ExpenseFilterService, defaultFilter } from '../expense-filter.service';

interface FilterChip {
  key: string;
  icon: string;
  label: string;
  remove: () => void;
}

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', opts);
const monthFmt = fmt({ month: 'short', year: 'numeric' });
const dayFmt = fmt({ day: 'numeric', month: 'short', year: 'numeric' });

/**
 * One removable chip per active filter + "Clear all" (R6 AC4).
 * The current month is the default, so it gets no chip.
 */
@Component({
  selector: 'app-active-filter-chips',
  standalone: false,
  templateUrl: './active-filter-chips.html',
  styleUrl: './active-filter-chips.scss',
})
export class ActiveFilterChips {
  private readonly filters = inject(ExpenseFilterService);
  private readonly filter = toSignal(this.filters.filter$, { initialValue: defaultFilter() });
  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  private readonly members = inject(GroupService).members;
  private readonly auth = inject(AuthService);
  private readonly labels = inject(LabelService);
  private readonly cards = inject(CardService).choices;

  protected readonly chips = computed<FilterChip[]>(() => {
    const f = this.filter();
    const chips: FilterChip[] = [];
    const s = this.filters;

    if (f.from || f.to) {
      const from = f.from ? dayFmt.format(fromIsoDate(f.from)) : '…';
      const to = f.to ? dayFmt.format(fromIsoDate(f.to)) : '…';
      chips.push({ key: 'range', icon: 'date_range', label: `${from} – ${to}`, remove: () => s.resetPeriod() });
    } else if (f.month && (f.labelId || f.month !== currentMonth())) {
      chips.push({ key: 'month', icon: 'calendar_month', label: monthFmt.format(monthToDate(f.month)), remove: () => s.resetPeriod() });
    }

    if (f.labelId) {
      const label = this.labels.of([f.labelId])[0];
      chips.push({ key: 'label', icon: label?.trip ? 'flight' : 'label', label: label?.name ?? 'Label', remove: () => s.setLabel(undefined) });
    }

    for (const id of f.categoryIds ?? []) {
      const name = this.categories().find((c) => c.id === id)?.name ?? 'Category';
      chips.push({
        key: `cat-${id}`,
        icon: 'category',
        label: name,
        remove: () => s.setCategories((s.value.categoryIds ?? []).filter((x) => x !== id)),
      });
    }

    if (f.paymentMethod) {
      const card = f.cardId && this.cards().find((c) => c.id === f.cardId);
      chips.push({ key: 'pay', icon: card ? 'credit_card' : 'payments', label: card ? cardLine(card) : PAYMENT_METHOD_MAP[f.paymentMethod].label, remove: () => s.setPayment(undefined) });
    }

    if (f.userId) {
      // R1 AC6 v13.4: "Paid by: Asha" / "Paid by: You"
      const name = f.userId === this.auth.userMe()?.user.id ? 'You' : (this.members().find((u) => u.id === f.userId)?.name ?? 'a former member');
      chips.push({ key: 'user', icon: 'person', label: `Paid by: ${name}`, remove: () => s.setUser(undefined) });
    }

    if (f.q) {
      chips.push({ key: 'q', icon: 'search', label: `“${f.q}”`, remove: () => s.setSearch('') });
    }
    if (f.counted === 'yes' || f.counted === 'no') {
      // R42 AC6 (v12)
      const label = f.counted === 'no' ? 'Not counted' : 'Counted';
      chips.push({ key: 'counted', icon: 'money_off', label, remove: () => s.setCounted('all') });
    }
    return chips;
  });

  protected clearAll(): void {
    this.filters.clear();
  }
}
