import { Component, computed, input, output } from '@angular/core';
import { Expense } from '../../../shared/models';
import { addDaysIso, todayIso } from '../../../shared/utils/date.utils';

interface DateGroup {
  date: string;
  /** "Today", "Yesterday" or the date itself (formatted in the template). */
  label: string | null;
  total: number;
  items: Expense[];
}

/**
 * Mobile expense list: cards grouped by date with a per-day total, plus "Load more"
 * (R2 AC2, NFR1). Items arrive newest first, so groups come out in order without sorting.
 */
@Component({
  selector: 'app-expense-card-list',
  standalone: false,
  templateUrl: './expense-card-list.html',
  styleUrl: './expense-card-list.scss',
})
export class ExpenseCardList {
  readonly expenses = input.required<Expense[]>();
  /** R34 AC2: whole-day totals from the server (also the expenses not loaded yet). */
  readonly dayTotals = input<Record<string, number>>({});
  /** R38 AC5: the just-added expense slides in. */
  readonly newId = input<string | null>(null);
  readonly hasMore = input(false);
  readonly loadingMore = input(false);
  /** R58 (v14.3): selected expenses; any → selection mode (a tap selects, no swipe). */
  readonly selectedIds = input<ReadonlySet<string>>(new Set());

  readonly loadMore = output<void>();
  readonly edit = output<Expense>();
  readonly delete = output<Expense>();
  readonly addAgain = output<Expense>();
  readonly toggleSelect = output<Expense>();

  protected readonly groups = computed<DateGroup[]>(() => {
    const today = todayIso();
    const yesterday = addDaysIso(today, -1);
    const groups: DateGroup[] = [];
    for (const e of this.expenses()) {
      let group = groups.at(-1);
      if (group?.date !== e.date) {
        group = {
          date: e.date,
          label: e.date === today ? 'Today' : e.date === yesterday ? 'Yesterday' : null,
          total: 0,
          items: [],
        };
        groups.push(group);
      }
      group.items.push(e);
      group.total = Math.round((group.total + e.amount) * 100) / 100;
    }
    // The server's figure covers the whole day; the loaded sum is only the fallback (older server).
    const server = this.dayTotals();
    for (const g of groups) g.total = server[g.date] ?? g.total;
    return groups;
  });
}
