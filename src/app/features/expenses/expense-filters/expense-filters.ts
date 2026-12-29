import { ConnectedPosition } from '@angular/cdk/overlay';
import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { LabelService } from '../../../core/services/label.service';
import { PAYMENT_METHODS } from '../../../shared/constants';
import { CountedFilter, PaymentMethod } from '../../../shared/models';
import { currentMonth, fromIsoDate, toIsoDate } from '../../../shared/utils/date.utils';
import { ExpenseFilterService, isDefaultFilter } from '../expense-filter.service';

type PeriodMode = 'month' | 'range';

/**
 * v18.0 (R85 AC4, design §45.2): under this width of the BAR (not the window: side menu, rail and scrollbar change it)
 * Category moves into the panel, so the names on the pills stay readable. Two dates need more room than a month.
 */
const NARROW_BAR: Record<PeriodMode, number> = { month: 900, range: 1040 };

/**
 * Filter controls (R6): month OR date range, categories (multi), payment method, search.
 * Every change is written straight to ExpenseFilterService (no "Apply" step); the service is
 * the single source of truth, and these controls are re-synced whenever it changes
 * (e.g. a chip was removed or "Clear" was pressed).
 *
 *   layout="inline"  → laptop bar, always one row (v18.0, R85): period, a pill search box, the Category pill and a
 *                      More pill (Payment, Paid by, Counted in a panel); on a narrow bar one Filters pill. An active
 *                      pill shows its value, so no separate chips row
 *   layout="stacked" → full-width fields (mobile bottom sheet)
 */
@Component({
  selector: 'app-expense-filters',
  standalone: false,
  templateUrl: './expense-filters.html',
  styleUrl: './expense-filters.scss',
  host: { '[class.stacked]': "layout() === 'stacked'" },
})
export class ExpenseFilters {
  private readonly filters = inject(ExpenseFilterService);
  private readonly destroyRef = inject(DestroyRef);

  readonly layout = input<'inline' | 'stacked'>('inline');
  /** The mobile page shows search outside the sheet, so the sheet hides it. */
  readonly showSearch = input(true);

  protected readonly paymentMethods = PAYMENT_METHODS;
  /** Group members (R13 AC9). */
  private readonly group = inject(GroupService);
  protected readonly members = this.group.members;
  /** R42 AC6 (v12): the Counted filter shows only while a category is actually left out of totals. */
  protected readonly showCounted = computed(() => !!this.group.excludedCategoryId());
  protected readonly counted = signal<CountedFilter>('all');
  protected readonly countedOptions: { value: CountedFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'yes', label: 'Counted' },
    { value: 'no', label: 'Not counted' },
  ];
  protected readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  protected readonly today = new Date();
  protected readonly maxMonth = currentMonth();

  protected readonly mode = signal<PeriodMode>('month');
  protected readonly month = signal(currentMonth());
  protected readonly rangeStart = new FormControl<Date | null>(null);
  protected readonly rangeEnd = new FormControl<Date | null>(null);
  protected readonly categoryIds = new FormControl<string[]>([], { nonNullable: true });
  protected readonly paymentMethod = new FormControl<PaymentMethod | null>(null);
  protected readonly user = new FormControl<string | null>(null);
  protected readonly label = new FormControl<string | null>(null);
  private readonly labelService = inject(LabelService);
  protected readonly labels = this.labelService.labels;
  private readonly selectedLabel = signal<string | null>(null);
  protected readonly search = new FormControl('', { nonNullable: true });
  protected readonly canClear = signal(false);

  /** "Food, Transport" for the closed category select. */
  private readonly selectedIds = signal<string[]>([]);
  protected readonly categoryNames = computed(() =>
    this.selectedIds()
      .map((id) => this.categories().find((c) => c.id === id)?.name)
      .filter((n): n is string => !!n),
  );
  protected readonly selectedCategoryNames = computed(() => this.categoryNames().join(', '));

  /** v11 pills: the value when set, the filter's name otherwise. */
  private readonly selectedPayment = signal<PaymentMethod | null>(null);
  private readonly selectedUser = signal<string | null>(null);
  /** What is on in the panel, in its order (R85 AC3): the pill shows the first and "+n". */
  protected readonly panelNames = computed(() => {
    const payment = this.selectedPayment();
    const user = this.selectedUser();
    const counted = this.counted();
    return [
      ...(this.narrow() ? this.categoryNames() : []),
      this.selectedLabel() && (this.labelService.of([this.selectedLabel()!])[0]?.name ?? 'Label'),
      payment && (this.paymentMethods.find((m) => m.value === payment)?.label ?? payment),
      user && (this.members().find((m) => m.id === user)?.name ?? 'Former member'),
      counted !== 'all' && this.countedOptions.find((o) => o.value === counted)?.label,
    ].filter((n): n is string => !!n);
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
    this.labelService.refresh().subscribe({ error: () => undefined });
    // Category moved in or out: the open panel's pill and content changed.
    effect(() => {
      this.narrow();
      untracked(() => this.panelOpen.set(false));
    });

    afterNextRender(() => {
      if (this.layout() !== 'inline') return;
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
      this.categoryIds.setValue(f.categoryIds ?? [], { emitEvent: false });
      this.selectedIds.set(f.categoryIds ?? []);
      this.paymentMethod.setValue(f.paymentMethod ?? null, { emitEvent: false });
      this.selectedPayment.set(f.paymentMethod ?? null);
      this.user.setValue(f.userId ?? null, { emitEvent: false });
      this.selectedUser.set(f.userId ?? null);
      this.label.setValue(f.labelId ?? null, { emitEvent: false });
      this.selectedLabel.set(f.labelId ?? null);
      this.counted.set(f.counted ?? 'all');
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

  protected onLabelChange(id: string | null): void {
    this.mode.set('month');
    this.filters.setLabel(id ?? undefined);
  }

  protected onRangeChange(): void {
    const start = this.rangeStart.value;
    const end = this.rangeEnd.value;
    if (start && end) this.filters.setRange(toIsoDate(start), toIsoDate(end));
  }

  protected onCategoriesChange(ids: string[]): void {
    this.filters.setCategories(ids);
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

  protected onPaymentChange(value: PaymentMethod | null): void {
    this.filters.setPaymentMethod(value ?? undefined);
  }

  protected onUserChange(value: string | null): void {
    this.filters.setUser(value ?? undefined);
  }

  protected onCountedChange(value: CountedFilter): void {
    this.filters.setCounted(value);
  }

  private measure(bar: HTMLElement): void {
    this.barWidth.set((bar.clientWidth * 16) / parseFloat(getComputedStyle(document.documentElement).fontSize));
  }

  protected clear(): void {
    this.mode.set('month');
    this.filters.clear();
  }
}
