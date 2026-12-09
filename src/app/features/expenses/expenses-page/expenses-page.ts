import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { PageEvent } from '@angular/material/paginator';
import { Subscription, filter, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ExpenseFormDialog } from '../../../shared/components/expense-form-dialog/expense-form-dialog';
import { AddExpenseFlow } from '../../../shared/components/expense-form-dialog/add-expense-flow.service';
import { Expense, PageSize } from '../../../shared/models';
import { closedMonthEffects } from '../../../shared/utils/closed-month';
import { currentMonth, fromIsoDate, monthLabel, monthToDate } from '../../../shared/utils/date.utils';
import { saveBlobResponse } from '../../../shared/utils/download.utils';
import { inrExact } from '../../../shared/utils/money';
import { ExpenseFilterService, countActiveFilters, defaultFilter } from '../expense-filter.service';
import { FilterSheet } from '../filter-sheet/filter-sheet';
import { RefreshService } from '../../../core/services/refresh.service';
import { haptic } from '../../../shared/utils/motion';

/** Mobile "Load more" fetches this many at a time. */
const MOBILE_PAGE_SIZE: PageSize = 25;

/**
 * Expenses page (R2 list, R3 edit, R4 delete + undo).
 * Laptop: table + paginator (replace page). Mobile: cards grouped by date + "Load more" (append).
 * The server does filtering, sorting and paging (NFR1); `totalAmount` covers ALL matches (R2 AC3).
 * Filters (R6) live in ExpenseFilterService; any change re-fetches from page 1.
 */
@Component({
  selector: 'app-expenses-page',
  standalone: false,
  templateUrl: './expenses-page.html',
  styleUrl: './expenses-page.scss',
})
export class ExpensesPage {
  private readonly expenseService = inject(ExpenseService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly groups = inject(GroupService); // R31 × R42: is a deleted expense counted?
  protected readonly isMobile = inject(LayoutService).isMobile;

  private readonly filterService = inject(ExpenseFilterService);
  private readonly addFlow = inject(AddExpenseFlow);
  private readonly bottomSheet = inject(MatBottomSheet);
  protected readonly filter = toSignal(this.filterService.filter$, { initialValue: defaultFilter() });
  protected readonly activeFilterCount = computed(() => countActiveFilters(this.filter()));
  /** Mobile search box (outside the sheet) — same service as the laptop bar. */
  protected readonly searchText = signal(this.filterService.value.q ?? '');
  protected readonly items = signal<Expense[]>([]);
  protected readonly total = signal(0);
  protected readonly totalAmount = signal(0);
  /** R42 AC6–AC7 (v12): not-counted part of the matching expenses (`totalAmount` is counted only). */
  protected readonly notCountedAmount = signal(0);
  /** The loaded list is "Not counted" only → the total line shows that sum instead. Set per response. */
  protected readonly onlyNotCounted = signal(false);
  /** R34 AC2: `YYYY-MM-DD` → that whole day's total (current filters), from the server. */
  protected readonly dayTotals = signal<Record<string, number>>({});
  /** 0-based (MatPaginator convention); the API is 1-based. */
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal<PageSize>(10);
  protected readonly loaded = signal(false);
  /** v13.3 (UX-EXP-003): the list couldn't load → "Couldn't load — Try again", never a fake "No expenses yet". */
  protected readonly loadError = signal(false);
  protected readonly loadingMore = signal(false);

  protected readonly hasMore = computed(() => this.items().length < this.total());
  protected readonly subtitle = computed(() => {
    const f = this.filter();
    const fmt = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat('en-IN', o).format(d);
    if (f.from || f.to) {
      const day = { day: 'numeric', month: 'short', year: 'numeric' } as const;
      const from = f.from ? fmt(day, fromIsoDate(f.from)) : '…';
      const to = f.to ? fmt(day, fromIsoDate(f.to)) : '…';
      return `${from} – ${to}`;
    }
    return f.month ? fmt({ month: 'long', year: 'numeric' }, monthToDate(f.month)) : '';
  });

  private request?: Subscription;

  /** R38 AC5: id of the expense just added — its row slides in (`.row--new`, styles.scss), then the mark clears. */
  protected readonly newId = signal<string | null>(null);
  private newTimer?: ReturnType<typeof setTimeout>;
  private markNew(id: string): void {
    clearTimeout(this.newTimer);
    this.newId.set(id);
    this.newTimer = setTimeout(() => this.newId.set(null), 1500);
  }

  constructor() {
    this.filterService.followCurrentMonth(); // R6 AC1 v13.4: before the first load
    this.applyDashboardLink();
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.reload());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        this.markNew(e.id);
        this.reload();
        this.sayWhereItWent(e);
      });
    // Reload from page 1 when the filters change (R6) or the layout switches (table ↔ cards page differently).
    effect(() => {
      this.filter();
      this.isMobile();
      untracked(() => this.reload());
    });
    // Keep the mobile search box in sync when a chip / "Clear" removes the search text.
    effect(() => {
      const q = this.filter().q ?? '';
      untracked(() => {
        if (q !== this.searchText().trim()) this.searchText.set(q);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.request?.unsubscribe();
      clearTimeout(this.searchTimer);
    });
  }

  /**
   * R36 AC2 / AC4 (design §19.5): `/expenses?category=…&month=YYYY-MM` or `?date=YYYY-MM-DD` from the dashboard.
   * Read ONCE, handed to the filter service, then removed from the URL (replaceUrl) — so a reload or Back
   * doesn't re-apply it over filters changed since. Runs before the first load, so only one fetch happens.
   */
  private applyDashboardLink(): void {
    const route = inject(ActivatedRoute);
    const q = route.snapshot.queryParamMap;
    const month = q.get('month') ?? undefined;
    const date = q.get('date') ?? undefined;
    const categoryId = q.get('category') ?? undefined;
    const counted = q.get('counted') ?? undefined; // R42 AC8 (v12): `?counted=no` from the dashboard
    if (!month && !date && !categoryId && !counted) return;
    this.filterService.applyLink({
      month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined,
      date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
      categoryId: categoryId && /^[a-f\d]{24}$/i.test(categoryId) ? categoryId : undefined,
      counted: counted === 'yes' || counted === 'no' ? counted : undefined,
    });
    inject(Router).navigate([], { relativeTo: route, queryParams: {}, replaceUrl: true });
  }

  /**
   * R1 AC3 v13.4 (FLOW-EXP-003): an expense outside the current filter (e.g. dated last month) wouldn't appear —
   * say where it went, with Show. Replaces the form's "Expense added" snackbar.
   */
  private sayWhereItWent(e: Expense): void {
    if (this.filterService.matches(e)) return;
    this.notification
      .undo(`Expense added to ${monthLabel(e.date.slice(0, 7))}`, 'Show', 6000)
      .subscribe(() => this.filterService.showMonth(e.date.slice(0, 7)));
  }

  /** Fresh load from page 1 (after filter change, add, edit, delete, undo). */
  protected reload(): void {
    this.pageIndex.set(0);
    this.load(false);
  }

  protected onPage(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize as PageSize);
    this.load(false);
  }

  protected onLoadMore(): void {
    this.pageIndex.update((i) => i + 1);
    this.load(true);
  }

  /**
   * Fetch one page. `append` = mobile "Load more" (keep existing cards); otherwise replace.
   * The previous request is cancelled so a slow response can never overwrite newer data.
   */
  private load(append: boolean): void {
    this.request?.unsubscribe();
    const size = this.isMobile() ? MOBILE_PAGE_SIZE : this.pageSize();
    this.loadingMore.set(append);
    const requested = this.filter();
    this.request = this.expenseService.list(requested, this.pageIndex() + 1, size).subscribe({
      next: (res) => {
        this.items.set(append ? [...this.items(), ...res.items] : res.items);
        // R34: whole-day totals; "Load more" adds the new page's days to the ones already known.
        this.dayTotals.set(append ? { ...this.dayTotals(), ...res.dayTotals } : (res.dayTotals ?? {}));
        this.total.set(res.total);
        this.totalAmount.set(res.totalAmount);
        this.notCountedAmount.set(res.notCountedAmount ?? 0);
        this.onlyNotCounted.set(requested.counted === 'no');
        this.loaded.set(true);
        this.loadError.set(false);
        this.loadingMore.set(false);
      },
      error: () => {
        this.loadingMore.set(false);
        // "Load more" failing keeps what is shown (the snackbar says why); a page load shows the error state.
        if (!append) this.loadError.set(true);
      },
    });
  }

  protected retryLoad(): void {
    this.loadError.set(false);
    this.loaded.set(false);
    this.load(false);
  }

  /** Mobile: filters in a bottom sheet (R6 AC5). */
  protected openFilterSheet(): void {
    this.bottomSheet.open(FilterSheet, { ariaLabel: 'Filters' });
  }

  /** Mobile search box: applied after a 300ms typing pause (R6 AC3). */
  private searchTimer?: ReturnType<typeof setTimeout>;
  protected onSearchInput(value: string): void {
    this.searchText.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.filterService.setSearch(value), 300); // R6 AC3
  }

  protected clearFilters(): void {
    this.filterService.clear();
  }

  protected readonly exporting = signal(false);

  /** R9: download the CURRENTLY FILTERED expenses as CSV (server builds it, with BOM for Excel). */
  protected exportCsv(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.expenseService.export(this.filter()).subscribe({
      next: (response) => {
        const name = saveBlobResponse(response, 'expenses.csv');
        this.notification.success(`Downloaded ${name}`);
        this.exporting.set(false);
      },
      error: () => this.exporting.set(false), // error snackbar shown by the interceptor
    });
  }

  /** Empty-state "Add expense" button (R2 AC4) — salary first, like the header button (R17 AC3). */
  protected onAdd(): void {
    // The list refreshes via ExpenseEventsService (constructor), like every other Add.
    this.addFlow.open().subscribe();
  }

  /** R33 AC4: a new expense with the same values — today, spent by me. Same Add flow (salary first, duplicates). */
  protected onAddAgain(e: Expense): void {
    this.addFlow.open({
      amount: e.amount,
      categoryId: e.categoryId,
      merchant: e.merchant,
      note: e.note,
      paymentMethod: e.paymentMethod,
    }).subscribe();
  }

  /** R3: same form as add, pre-filled. */
  protected onEdit(expense: Expense): void {
    ExpenseFormDialog.open(this.dialog, this.isMobile(), { expense })
      .pipe(filter(Boolean))
      .subscribe(() => this.reload());
  }

  /** R4: confirm → delete → "Expense deleted · UNDO" (5 s) → restore on Undo. */
  protected onDelete(expense: Expense): void {
    const label = [expense.merchant || expense.note || expense.category?.name, inrExact(expense.amount)]
      .filter(Boolean)
      .join(' · ');
    // R31 AC3: a closed month says what deleting does to it. Undo (below) never asks.
    const closed = closedMonthEffects(
      { date: expense.date, amount: expense.amount, counted: !this.groups.isExcluded(expense.categoryId) },
      null,
      currentMonth(),
      this.auth.userMe()?.group?.planStartMonth,
    );
    ConfirmDialog.open(this.dialog, { title: 'Delete expense?', message: [label, ...closed].join('\n\n') })
      .pipe(
        filter(Boolean),
        switchMap(() => this.expenseService.delete(expense.id)),
        tap(() => {
          haptic(); // R38 AC4
          this.reload();
        }),
        switchMap(() => this.notification.undo('Expense deleted')),
        switchMap(() => this.expenseService.restore(expense.id)),
      )
      .subscribe(() => {
        this.notification.success('Expense restored');
        this.reload();
      });
  }
}
