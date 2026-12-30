import { Component, booleanAttribute, computed, input, model, output } from '@angular/core';
import { addMonths, currentMonth, monthToDate } from '../../utils/date.utils';

/**
 * ‹ Nov 2026 › month selector (R6 AC1, R7 AC5, R8 AC2). Two-way binding:
 *
 *   <app-month-picker [(month)]="selectedMonth" />
 *
 * Next is disabled after `max` (default: current month) — no point browsing empty future months.
 * Previous is disabled before `min` when one is given (v13.2: Notes start at the plan start month).
 */
@Component({
  selector: 'app-month-picker',
  standalone: false,
  templateUrl: './month-picker.html',
  styleUrl: './month-picker.scss',
  host: { '[class.wide]': 'wide()' },
})
export class MonthPicker {
  /** `YYYY-MM`. `model()` = an input that can also write back (two-way binding). */
  readonly month = model(currentMonth());
  readonly max = input(currentMonth());
  readonly min = input<string | null | undefined>(null);

  /** v22.0 (R114 AC6): shown for month '' = no month chosen; ‹ then starts at `max`. */
  readonly emptyText = input('');
  /** v23.3 (R118 AC1): the month's name is a button (Home: the months of a year). */
  readonly choosable = input(false);
  readonly choose = output<void>();
  /** v24.0: the whole width, no pill, the month's full name (Filters). */
  readonly wide = input(false, { transform: booleanAttribute });

  protected readonly date = computed(() => monthToDate(this.month() || this.max()));
  // 'YYYY-MM' strings compare correctly as text.
  protected readonly canGoNext = computed(() => !!this.month() && this.month() < this.max());
  protected readonly canGoPrevious = computed(() => {
    const min = this.min();
    return !min || !this.month() || this.month() > min;
  });

  protected previous(): void {
    if (this.canGoPrevious()) this.month.set(this.month() ? addMonths(this.month(), -1) : this.max());
  }

  protected next(): void {
    if (this.canGoNext()) this.month.set(addMonths(this.month(), 1));
  }
}
