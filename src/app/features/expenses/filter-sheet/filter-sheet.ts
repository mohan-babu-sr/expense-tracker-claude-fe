import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { formPopup } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { currentMonth, dayLabel } from '../../../shared/utils/date.utils';
import { ExpenseFilterService, isDefaultFilter } from '../expense-filter.service';
import { FilterGroup, FilterGroups } from '../filter-groups';

/** Filters below the laptop (R6 AC5; v24.0, R119 AC10, design §78.6): month or two dates, then a row for each filter. */
@Component({
  selector: 'app-filter-sheet',
  standalone: false,
  templateUrl: './filter-sheet.html',
  styleUrl: './filter-sheet.scss',
  providers: [FilterGroups],
})
export class FilterSheet {
  private readonly service = inject(ExpenseFilterService);
  protected readonly filters = inject(FilterGroups);
  protected readonly popup = formPopup<void>();

  protected readonly filter = this.filters.filter;
  protected readonly maxMonth = currentMonth();
  protected readonly byDates = signal(!!(this.filter().from || this.filter().to));
  /** Applied together: one date alone filters nothing. */
  protected readonly from = linkedSignal(() => this.filter().from ?? '');
  protected readonly to = linkedSignal(() => this.filter().to ?? '');
  protected readonly dayLabel = dayLabel;
  /** Back from a month to all dates of the label (R114 AC6). */
  protected readonly canShowAllDates = computed(() => !!this.filter().labelId && !!this.filter().month);
  protected readonly canClear = computed(() => {
    const { q, ...rest } = this.filter();
    return !isDefaultFilter(rest);
  });

  static open(forms: FormWindow): void {
    forms.open(FilterSheet, { label: 'Filters' }).subscribe();
  }

  protected useMonth(): void {
    if (!this.byDates()) return;
    this.byDates.set(false);
    this.from.set('');
    this.to.set('');
    if (this.filter().from || this.filter().to) this.service.resetPeriod();
  }

  protected setMonth(month: string): void {
    this.service.setMonth(month);
  }

  protected allDates(): void {
    this.service.resetPeriod();
  }

  protected setFrom(day: string): void {
    this.from.set(day);
    if (this.to() && this.to() < day) this.to.set(day);
    this.applyDates();
  }

  protected setTo(day: string): void {
    this.to.set(day);
    if (this.from() > day) this.from.set(day);
    this.applyDates();
  }

  /** "2 chosen" while the pills are open under it. */
  protected value(g: FilterGroup, open: boolean): string {
    return open && g.chosen.length > 1 ? `${g.chosen.length} chosen` : this.filters.names(g);
  }

  protected clear(): void {
    this.byDates.set(false);
    this.from.set('');
    this.to.set('');
    this.service.clearButSearch();
  }

  private applyDates(): void {
    if (this.from() && this.to()) this.service.setRange(this.from(), this.to());
  }
}
