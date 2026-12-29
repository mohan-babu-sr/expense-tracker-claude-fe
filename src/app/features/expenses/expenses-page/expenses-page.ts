import { DOCUMENT, Location } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { LabelService } from '../../../core/services/label.service';
import { InlineExpenseEdit } from '../editable-cell/inline-expense-edit.service';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { PageEvent } from '@angular/material/paginator';
import { HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Observable, Subscription, catchError, filter, finalize, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ExpenseFormDialog } from '../../../shared/components/expense-form-dialog/expense-form-dialog';
import { AddExpenseFlow } from '../../../shared/components/expense-form-dialog/add-expense-flow.service';
import { Expense, ExpenseBulkInput, ExpenseBulkResult, MissingSalary, PageSize, PaymentMethod } from '../../../shared/models';
import { closedMonthEffects, closedMonthLines } from '../../../shared/utils/closed-month';
import { currentMonth, fromIsoDate, monthLabel, monthToDate, todayIso } from '../../../shared/utils/date.utils';
import { saveBlobResponse } from '../../../shared/utils/download.utils';
import { inrExact } from '../../../shared/utils/money';
import { ExpenseFilterService, countActiveFilters, defaultFilter } from '../expense-filter.service';
import { FilterSheet } from '../filter-sheet/filter-sheet';
import { ExpenseDetailPanel } from '../expense-detail-panel/expense-detail-panel';
import { ExpenseSelection, TICK_MAX } from '../expense-selection';
import { ExpenseTable } from '../expense-table/expense-table';
import { RefreshService } from '../../../core/services/refresh.service';
import { haptic } from '../../../shared/utils/motion';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { CategoryService } from '../../../core/services/category.service';
import { CategoryPickerService } from '../../../shared/components/category-picker/category-picker.service';
import { LabelPickerService } from '../../../shared/components/label-picker/label-picker.service';
import { LabelSaver } from '../../../shared/components/label-picker/label-saver.service';
import { BatchSalaryDialog } from '../add-several/batch-salary-dialog/batch-salary-dialog';
import { BulkDateDialog } from '../bulk-date-dialog/bulk-date-dialog';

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
  // R59 (v14.3): table edits — one per page, so the cells share the category list and reload this page.
  providers: [InlineExpenseEdit, ExpenseSelection],
})
export class ExpensesPage {
  private readonly expenseService = inject(ExpenseService);
  private readonly document = inject(DOCUMENT);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly groups = inject(GroupService); // R31 × R42: is a deleted expense counted?
  private readonly layout = inject(LayoutService);
  protected readonly isMobile = this.layout.isMobile;
  /** R55 AC1: the phone keeps header actions in a ⋯ menu. */
  protected readonly isPhone = computed(() => this.layout.navMode() === 'bar');

  private readonly filterService = inject(ExpenseFilterService);
  private readonly addFlow = inject(AddExpenseFlow);
  private readonly labels = inject(LabelService);
  private readonly labelPicker = inject(LabelPickerService);
  private readonly labelSaver = inject(LabelSaver);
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
    return f.month ? fmt({ month: 'long', year: 'numeric' }, monthToDate(f.month)) : 'All dates'; // R114 AC6
  });

  private request?: Subscription;

  // ---- R57 (v14.3): detail panel on the laptop, driven by `?expense=<id>` (Back closes it, a reload reopens it) ----
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  private readonly table = viewChild(ExpenseTable);
  private readonly panel = viewChild(ExpenseDetailPanel);
  /** The id in the address. */
  private readonly panelId = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('expense'))), { initialValue: null });
  /** Fetched on its own when the open expense isn't on this page (a reload on page 2, or it moved month). */
  private readonly fetched = signal<Expense | null>(null);
  /** What the panel shows — laptop only (R57 AC4: below 960px nothing changes). */
  protected readonly panelExpense = computed(() => {
    const id = this.panelId();
    if (!id || this.isMobile()) return null;
    return this.items().find((e) => e.id === id) ?? (this.fetched()?.id === id ? this.fetched() : null);
  });
  protected readonly panelEditing = signal(false);
  /** This page pushed the `?expense=` entry → closing goes Back (no leftover history step). */
  private pushedPanel = false;

  /** R38 AC5: id of the expense just added — its row slides in (`.row--new`, styles.scss), then the mark clears. */
  protected readonly newId = signal<string | null>(null);
  private newTimer?: ReturnType<typeof setTimeout>;
  private markNew(id: string): void {
    clearTimeout(this.newTimer);
    this.newId.set(id);
    this.newTimer = setTimeout(() => this.newId.set(null), 1500);
  }

  constructor() {
    // R57: an id in the address that isn't in the loaded list → fetch it alone; gone (deleted / not mine to see) → close.
    effect(() => {
      const id = this.panelId();
      if (!id || this.isMobile() || !this.loaded() || this.items().some((e) => e.id === id) || this.fetched()?.id === id) return;
      untracked(() =>
        this.expenseService
          .get(id)
          .pipe(catchError(() => of(null)))
          .subscribe((e) => (e ? this.fetched.set(e) : this.closePanel())),
      );
    });
    // Its label was deleted on another page.
    const label = this.filterService.value.labelId;
    if (label && this.labels.loaded() && !this.labels.of([label]).length) this.filterService.setLabel(undefined);
    this.filterService.followCurrentMonth(); // R6 AC1 v13.4: before the first load
    // The first one is read right here. v19.7: a later one too — the laptop's notifications panel opens a month over this very page.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((q) => this.applyLink(q));
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.reload());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    const events = inject(ExpenseEventsService);
    events.added$.pipe(takeUntilDestroyed()).subscribe((e) => {
      this.markNew(e.id);
      this.reload();
      this.sayWhereItWent(e);
    });
    // v14.2: Add several's Undo removed a whole batch.
    // v22.0: labels put on or taken off; the page stays where it is.
    events.changed$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.fetched.set(null);
      this.afterBulk();
    });
    // R59: a value edited (or its edit undone) in the table.
    inject(InlineExpenseEdit).changed$.pipe(takeUntilDestroyed()).subscribe(() => this.reload());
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
   * R36 AC2 / AC4 (design §19.5): `/expenses?category=…&month=YYYY-MM` or `?date=YYYY-MM-DD` from the dashboard;
   * R56: `?add=1` from the app shortcut.
   * v19.7 (R105 AC4): also from the notification about an expense in my name.
   * Read ONCE, handed to the filter service, then removed from the URL (replaceUrl) — so a reload or Back
   * doesn't re-apply it over filters changed since. Runs before the first load, so only one fetch happens.
   */
  private applyLink(q: ParamMap): void {
    const month = q.get('month') ?? undefined;
    const date = q.get('date') ?? undefined;
    const categoryId = q.get('category') ?? undefined;
    const counted = q.get('counted') ?? undefined; // R42 AC8 (v12): `?counted=no` from the dashboard
    const labelId = q.get('label') ?? undefined; // R114 AC6 (v22.0): from a trip or the Labels tab
    // R56 AC1 (v14.2): the home-screen shortcut "Add expense" is `/expenses?add=1` — open Add once, as the button does.
    const add = q.get('add') === '1';
    if (!month && !date && !categoryId && !counted && !labelId && !add) return;
    if (add) afterNextRender(() => this.onAdd(), { injector: this.injector });
    if (month || date || categoryId || counted || labelId) {
      this.filterService.applyLink({
        month: month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined,
        date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined,
        categoryId: categoryId && /^[a-f\d]{24}$/i.test(categoryId) ? categoryId : undefined,
        labelId: labelId && /^[a-f\d]{24}$/i.test(labelId) ? labelId : undefined,
        counted: counted === 'yes' || counted === 'no' ? counted : undefined,
      });
    }
    // Keep `?expense=` (R57: a reload reopens the panel) — only the one-time links go.
    this.router.navigate([], { relativeTo: this.route, queryParams: { expense: q.get('expense') }, replaceUrl: true });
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
    this.load(false, true); // R95 AC4: the ticks stay
  }

  protected onLoadMore(): void {
    this.load(true, true, this.pageIndex() + 1);
  }

  /**
   * Fetch one page. `append` = mobile "Load more" (keep existing cards); otherwise replace.
   * The previous request is cancelled so a slow response can never overwrite newer data.
   */
  private load(append: boolean, keepTicks = append, index = this.pageIndex()): void {
    this.request?.unsubscribe();
    const size = this.isMobile() ? MOBILE_PAGE_SIZE : this.pageSize();
    this.loadingMore.set(append);
    const requested = this.filter();
    this.request = this.expenseService.list(requested, index + 1, size).subscribe({
      next: (res) => {
        // v19.2 (R100 AC2): everything on the last page was deleted → the page before it, never an empty table.
        if (!append && index > 0 && !res.items.length && res.total) return this.load(false, keepTicks, Math.ceil(res.total / size) - 1);
        this.labels.ensure(res.items.flatMap((e) => e.labelIds ?? [])); // names, also of a label somebody just made
        this.pageIndex.set(index); // only now: a failed "Load more" asks for the same page again
        this.items.set(append ? [...this.items(), ...res.items] : res.items);
        if (!keepTicks) this.selection.clear(); // the list may be another one now
        this.selection.shown.set({ items: this.items(), total: res.total, amount: Math.round((res.totalAmount + (res.notCountedAmount ?? 0)) * 100) / 100 });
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

  /** R95 AC1: something is ticked, or a filter / search is on (another month or a range is one too). */
  protected readonly canExport = computed(
    () => !this.exporting() && this.total() > 0 && (this.selection.count() > 0 || this.activeFilterCount() > 0),
  );
  protected readonly exportHint = computed(() =>
    this.total() > 0 && !this.exporting() && !this.canExport() ? 'Select, filter or search first' : '',
  );

  /** R95 AC2: the ticked expenses, else everything the filter matches, as an Excel file made by the server. */
  protected exportExcel(): void {
    if (!this.canExport()) return; // the button stays focusable while off, so it can say why
    this.exporting.set(true);
    this.expenseService
      .export(this.filter(), this.selection.forExport())
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (response) => this.notification.success(`Downloaded ${saveBlobResponse(response, 'expenses.xlsx')}`),
        error: () => undefined, // error snackbar shown by the interceptor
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
      labelIds: this.labels.of(e.labelIds).filter((l) => !l.trip || l.trip.to >= todayIso()).map((l) => l.id), // AC4: not a finished trip
    }).subscribe();
  }

  /** R3: same form as add, pre-filled. v17.1 (R76 AC2): its footer also has Add again and Delete. */
  protected onEdit(expense: Expense): void {
    ExpenseFormDialog.openExisting(this.dialog, this.layout.fullScreenForms(), expense)
      .pipe(filter(Boolean))
      .subscribe((r) => {
        if ('addAgain' in r) this.onAddAgain(r.addAgain);
        else if ('delete' in r) this.onDelete(r.delete);
        else this.reload();
      });
  }

  /**
   * v17.1 (R76 AC2): the header's Select — the keyboard / screen-reader way into selection now that the rows have no
   * ⋮. Starts with my newest expense on screen ticked (else the newest); taps add or remove rows, the bar's ✕ ends it.
   */
  protected startSelect(): void {
    const e = this.items().find((x) => this.auth.canChange(x)) ?? this.items()[0];
    if (e) this.toggleCheck(e);
  }

  // ---- R58 (v14.3): select many ------------------------------------------------------------------------------------

  private readonly categoryPicker = inject(CategoryPickerService);
  private readonly categoryList = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  /** Ticked expenses, everyone's (R95 AC4). Changing and deleting still need all of them to be mine (R23). */
  protected readonly selection = inject(ExpenseSelection);
  protected readonly bulkBusy = signal(false);

  /** Tick / untick one (table checkbox, long-press, a tap while selecting); `range` = Shift (table). */
  protected toggleCheck(e: Expense, range = false): void {
    if (this.selection.count() === 0 && this.isMobile()) haptic(); // R38 AC4: selection mode starts
    if (!this.selection.toggle(e, range)) this.notification.error(`${TICK_MAX} at most one by one. Select all has no limit.`);
  }

  protected bulkCategory(origin: ElementRef<HTMLElement>): void {
    this.categoryPicker
      .open({ categories: this.categoryList, selectedId: null, recentIds: signal<string[]>([]), excludedId: this.groups.excludedCategoryId() }, origin)
      .pipe(filter((id): id is string => !!id))
      .subscribe((categoryId) => this.runBulk({ action: 'update', changes: { categoryId } }));
  }

  protected bulkPayment(paymentMethod: PaymentMethod | null): void {
    this.runBulk({ action: 'update', changes: { paymentMethod } });
  }

  protected bulkDate(): void {
    BulkDateDialog.open(this.dialog, { count: this.selection.count() })
      .pipe(filter((d): d is string => !!d))
      .subscribe((date) => this.runBulk({ action: 'update', changes: { date } }));
  }

  /** v22.0 (R114 AC7): labels on all ticked ones, also others'. A label only some of them have stays as it is unless it is tapped. */
  protected bulkLabels(): void {
    const rows = this.selection.rows();
    if (!rows?.length || this.bulkBusy()) return;
    const used = [...new Set(rows.flatMap((e) => e.labelIds ?? []))];
    const all = used.filter((id) => rows.every((e) => e.labelIds?.includes(id)));
    this.labelPicker.open({ all, some: used.filter((id) => !all.includes(id)) }).subscribe(({ on, some }) => {
      const add = on.filter((id) => !all.includes(id));
      const remove = used.filter((id) => !on.includes(id) && !some.includes(id));
      if (!add.length && !remove.length) return;
      this.bulkBusy.set(true);
      this.labelSaver
        .save({ ids: rows.map((e) => e.id), add, remove }, (n) => `${n} ${n === 1 ? 'expense' : 'expenses'} changed`)
        .pipe(finalize(() => this.bulkBusy.set(false)))
        .subscribe(() => {
          this.bulkBusy.set(false);
          this.selection.clear();
        });
    });
  }

  protected bulkDelete(): void {
    this.runBulk({ action: 'delete' });
  }

  /**
   * R58 AC4–AC5: ask the server first (dryRun: salary first → 409; closed months → one confirm with a line per
   * month), then do it all at once, then "3 expenses changed · Undo" (5 s). Delete always confirms.
   */
  private runBulk(base: Pick<ExpenseBulkInput, 'action' | 'changes'>): void {
    const ids = (this.selection.rows() ?? []).map((e) => e.id);
    if (!ids.length || this.selection.exportOnly() || this.bulkBusy()) return;
    this.bulkBusy.set(true);
    this.expenseService
      .bulk({ ...base, ids, dryRun: true })
      .pipe(
        switchMap((dry) => this.confirmBulk(base.action, ids.length, dry)),
        switchMap((ok) => (ok ? this.expenseService.bulk({ ...base, ids }) : EMPTY)),
        finalize(() => this.bulkBusy.set(false)),
      )
      .subscribe({
        next: (result) => this.bulkDone(base.action, ids, result),
        error: (err: HttpErrorResponse) => {
          if (err.status === 409 && err.error?.code === 'SALARY_REQUIRED') {
            // R17 AC3: a new date in a month without the salary — enter it, then try again.
            BatchSalaryDialog.open(this.dialog, { missing: err.error.missing as MissingSalary[], me: this.auth.userMe()?.user.id ?? '' })
              .pipe(filter(Boolean))
              .subscribe(() => this.runBulk(base));
            return;
          }
          this.notification.error(errorMessage(err));
        },
      });
  }

  private confirmBulk(action: ExpenseBulkInput['action'], n: number, dry: ExpenseBulkResult): Observable<boolean> {
    const lines = closedMonthLines(dry.closedMonths ?? [], currentMonth());
    const what = `${n} ${n === 1 ? 'expense' : 'expenses'}`;
    if (action !== 'delete' && !lines.length) return of(true);
    return ConfirmDialog.open(this.dialog, {
      title: action === 'delete' ? `Delete ${what}?` : `Change ${what}?`,
      message: [`${what} · ${inrExact(this.selection.amount())}`, ...lines].join('\n\n'),
      confirmText: action === 'delete' ? 'Delete' : 'Change',
    }).pipe(map(Boolean));
  }

  /** The table reloads its page; the cards start again at the first (one page would replace all that "Load more" showed). */
  private afterBulk(): void {
    if (this.isMobile()) this.reload();
    else this.load(false);
  }

  private bulkDone(action: ExpenseBulkInput['action'], ids: string[], result: ExpenseBulkResult): void {
    haptic(); // R38 AC4
    const what = `${result.count} ${result.count === 1 ? 'expense' : 'expenses'}`;
    if (action === 'delete' && this.panelId() && ids.includes(this.panelId()!)) {
      this.panelEditing.set(false);
      this.pushedPanel = false;
      this.router.navigate([], { relativeTo: this.route, queryParams: { expense: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    this.fetched.set(null);
    this.selection.clear();
    this.afterBulk();
    // Undo (R58 AC5): a change puts back the earlier values; a delete brings them all back. Undo never asks.
    this.notification
      .undo(`${what} ${action === 'delete' ? 'deleted' : 'changed'}`, 'Undo', 5000)
      .pipe(switchMap(() => (action === 'delete' ? this.expenseService.bulk({ action: 'restore', ids }) : this.expenseService.bulk({ action: 'update', items: result.before ?? [] }))))
      .subscribe({
        next: () => {
          this.notification.success(action === 'delete' ? `${what} restored` : 'Changes undone');
          this.afterBulk();
        },
        error: (err: HttpErrorResponse) => this.notification.error(errorMessage(err)),
      });
  }

  // ---- R57 detail panel -------------------------------------------------------------------------------------------

  /** Click / Enter / ↑ ↓ on a row (or its ✎ with `edit`) → that expense in the panel. Asks first over unsaved edits. */
  protected openPanel(e: Expense, edit = false): void {
    const current = this.panelExpense();
    if (current?.id === e.id) {
      if (edit) this.panelEditing.set(true);
      return;
    }
    this.leavePanelEdit().subscribe((ok) => {
      if (!ok) {
        if (current) this.table()?.focusRow(current.id); // stay on the row being edited
        return;
      }
      this.panelEditing.set(edit);
      const replace = !!current; // moving between rows replaces; the first open adds one Back step
      if (!replace) this.pushedPanel = true;
      this.router
        .navigate([], { relativeTo: this.route, queryParams: { expense: e.id }, queryParamsHandling: 'merge', replaceUrl: replace })
        .then(() =>
          // The open panel hides a column, which re-renders the cells: a clicked value (R59) loses the focus →
          // put it on its row, so Esc / ↑ / ↓ keep working.
          afterNextRender(
            () => {
              const doc = this.document;
              if (!doc.activeElement || doc.activeElement === doc.body) this.table()?.focusRow(e.id);
            },
            { injector: this.injector },
          ),
        );
    });
  }

  /** Esc / ✕ → close; the focus goes back to the row (R57 AC3). */
  protected closePanel(): void {
    const id = this.panelId();
    if (!id) return;
    this.leavePanelEdit().subscribe((ok) => {
      if (!ok) return;
      this.panelEditing.set(false);
      if (this.pushedPanel) {
        this.pushedPanel = false;
        this.location.back();
      } else {
        this.router.navigate([], { relativeTo: this.route, queryParams: { expense: null }, queryParamsHandling: 'merge', replaceUrl: true });
      }
      afterNextRender(() => this.table()?.focusRow(id), { injector: this.injector });
    });
  }

  /** Cancel in the panel's form: back to the details (asking first when something was typed). */
  protected cancelPanelEdit(): void {
    this.leavePanelEdit().subscribe((ok) => {
      if (!ok) return;
      this.panelEditing.set(false);
      afterNextRender(() => this.panel()?.focusHeading(), { injector: this.injector });
    });
  }

  /** Saved in the panel: the list (and totals) reload; the panel shows the saved values. */
  protected onPanelSaved(): void {
    this.fetched.set(null);
    this.load(false);
  }

  /** R57 AC3: "Discard changes?" when the panel's form has unsaved changes; true = go ahead. */
  private leavePanelEdit(): Observable<boolean> {
    if (!this.panel()?.hasUnsavedChanges()) return of(true);
    return ConfirmDialog.open(this.dialog, {
      title: 'Discard changes?',
      message: 'What you changed in this expense is not saved.',
      confirmText: 'Discard',
      cancelText: 'Keep editing',
    }).pipe(map(Boolean));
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
          if (this.panelId() === expense.id) {
            this.panelEditing.set(false);
            this.pushedPanel = false;
            this.router.navigate([], { relativeTo: this.route, queryParams: { expense: null }, queryParamsHandling: 'merge', replaceUrl: true });
          }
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
