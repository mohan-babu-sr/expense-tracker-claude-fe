import { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { currentMonth, fromIsoDate, toIsoDate } from '../../../shared/utils/date.utils';
import { ExpenseFilterService, isDefaultFilter } from '../expense-filter.service';
import { FilterGroups } from '../filter-groups';

type PeriodMode = 'month' | 'range';

/**
 * v18.0 (R85 AC4, design §45.2): under this width of the BAR (not the window: side menu, rail and scrollbar change it)
 * Category moves into the panel, so the names on the pills stay readable. Two dates need more room than a month.
 */
const NARROW_BAR: Record<PeriodMode, number> = { month: 900, range: 1040 };

/**
 * The laptop's filter bar (R6), always one row (v18.0, R85): month OR date range, a pill search box, the Category pill and a More
 * pill (Label, Payment, Paid by, Counted in a panel); on a narrow bar one Filters pill. An active pill shows its value, so there is
 * no separate chips row. Below the laptop: `FilterSheet`.
 * Every change is written straight to ExpenseFilterService (no "Apply" step); the service is the single source of truth, and these
 * controls are re-synced whenever it changes (e.g. "Clear" was pressed).
 */
@Component({
  selector: 'app-expense-filters',
  standalone: false,
  templateUrl: './expense-filters.html',
  styleUrl: './expense-filters.scss',
  providers: [FilterGroups],
})
export class ExpenseFilters {
  private readonly filters = inject(ExpenseFilterService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly groups = inject(FilterGroups);
  protected readonly categories = this.groups.categories;
  protected readonly today = new Date();
  protected readonly maxMonth = currentMonth();

  protected readonly mode = signal<PeriodMode>('month');
  protected readonly month = signal(currentMonth());
  protected readonly rangeStart = new FormControl<Date | null>(null);
  protected readonly rangeEnd = new FormControl<Date | null>(null);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly canClear = signal(false);

  /** "Food, Transport" for the closed category select. */
  private readonly selectedIds = signal<string[]>([]);
  protected readonly categoryNames = computed(() =>
    this.selectedIds()
      .map((id) => this.categories().find((c) => c.id === id)?.name)
      .filter((n): n is string => !!n),
  );
  /** What is on in the panel, in its order (R85 AC3): the pill shows the first and "+n". */
  protected readonly panelNames = computed(() => {
    const groups = this.groups.groups().filter((g) => this.narrow() || g.id !== 'category');
    return groups.flatMap((g) => (g.id === 'category' ? this.categoryNames() : g.chosen.length ? [this.groups.names(g)] : []));
  });

  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
  /** The bar's width in "16px text" pixels: Large / Larger text (R47) widens the pills, so the bar counts as smaller. */
  private readonly barWidth = signal(Infinity);
  protected readonly narrow = computed(() => this.barWidth() < NARROW_BAR[this.mode()]);
  protected readonly panelOpen = signal(false);
  protected readonly panelPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
  ];

  constructor() {
    // Category moved in or out: the open panel's pill and content changed.
    effect(() => {
      this.narrow();
      untracked(() => this.panelOpen.set(false));
    });

    afterNextRender(() => {
      const el = this.bar().nativeElement;
      const observer = new ResizeObserver(() => this.measure(el));
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
      this.measure(el);
    });

    // Service → controls (emitEvent: false so syncing doesn't write back and loop).
    this.filters.filter$.pipe(takeUntilDestroyed()).subscribe((f) => {
      if (f.from || f.to) {
        this.mode.set('range');
        this.rangeStart.setValue(f.from ? fromIsoDate(f.from) : null, { emitEvent: false });
        this.rangeEnd.setValue(f.to ? fromIsoDate(f.to) : null, { emitEvent: false });
      } else {
        // Keep "range" mode while the user is still picking the two dates.
        const pickingRange = this.mode() === 'range' && !isDefaultFilter(f) && !this.rangeEnd.value;
        if (!pickingRange) this.mode.set('month');
        this.month.set(f.month ?? (f.labelId ? '' : currentMonth()));
        if (isDefaultFilter(f)) {
          this.rangeStart.setValue(null, { emitEvent: false });
          this.rangeEnd.setValue(null, { emitEvent: false });
        }
      }
      this.selectedIds.set(f.categoryIds ?? []);
      if ((f.q ?? '') !== this.search.value.trim()) this.search.setValue(f.q ?? '', { emitEvent: false });
      this.canClear.set(!isDefaultFilter(f));
    });

    // Search: apply after a 300ms pause in typing (R6 AC3).
    this.search.valueChanges
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.filters.setSearch(q));
  }

  protected onModeChange(mode: PeriodMode): void {
    this.mode.set(mode);
    // Back to month mode → current month. Range mode waits until both dates are picked.
    if (mode === 'month') this.allDates();
  }

  protected onMonthChange(month: string): void {
    this.filters.setMonth(month);
  }

  /** With a label: all dates; else the current month. */
  protected allDates(): void {
    this.filters.resetPeriod();
  }

  protected onRangeChange(): void {
    const start = this.rangeStart.value;
    const end = this.rangeEnd.value;
    if (start && end) this.filters.setRange(toIsoDate(start), toIsoDate(end));
  }

  /** Category menu (inline bar): tick / untick one category; the menu stays open for more. */
  protected isCategorySelected(id: string): boolean {
    return this.selectedIds().includes(id);
  }

  protected toggleCategory(id: string, event: Event): void {
    event.stopPropagation(); // keep the menu open
    const ids = this.selectedIds();
    this.filters.setCategories(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  private measure(bar: HTMLElement): void {
    this.barWidth.set((bar.clientWidth * 16) / parseFloat(getComputedStyle(document.documentElement).fontSize));
  }

  protected clear(): void {
    this.mode.set('month');
    this.filters.clear();
  }
}
