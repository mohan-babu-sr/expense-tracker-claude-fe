import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subscription, concat, filter, last, map, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { BudgetService } from '../../../core/services/budget.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { NotificationService } from '../../../core/services/notification.service';
import { BudgetLevel, BudgetStatus, BudgetSummary, Category, LimitMonths, MemberBudget, Transfer } from '../../../shared/models';
import { closedMonthTransferEffect } from '../../../shared/utils/closed-month';
import { currentMonth, monthLabel, monthToDate } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { BudgetDialog } from '../budget-dialog/budget-dialog';
import { LimitFormResult, RemovedAmount } from '../limit-form';
import { MemberLimitDialog } from '../member-limit-dialog/member-limit-dialog';
import { categorySummary, overSubject } from '../category-summary';
import { RefreshService } from '../../../core/services/refresh.service';
import { FormWindow } from '../../../shared/components/form/form-window';
import { TransferSheet } from '../transfer-sheet/transfer-sheet';

/**
 * Budgets page (R8, R15; v17.2 R77): pick a month, see
 *  - the hero "Category budgets": Σ left of Σ budgets, one bar, one line (R77 AC2),
 *  - By category: stacked rows per category budget (R8 AC2, AC3; R77 AC3),
 *  - People · limits: the group total (sum of the member limits, R15 AC3) in the head, then each member's limit,
 *    spent and balance — visible to everyone, "You" first (R15 AC2, AC4),
 *  - Transfers in <month>: money between members, which moves their limits in that month only (v19.0, R98).
 * Every month keeps its own limits and budgets, also of people who have left since (v19.6, R104).
 * Only the owner sees add / edit buttons (R15 AC5); the API enforces it anyway.
 */
@Component({
  selector: 'app-budgets-page',
  standalone: false,
  templateUrl: './budgets-page.html',
  styleUrl: './budgets-page.scss',
})
export class BudgetsPage {
  private readonly budgetService = inject(BudgetService);
  private readonly categoryService = inject(CategoryService);
  private readonly auth = inject(AuthService);
  private readonly forms = inject(FormWindow);
  private readonly dialog = inject(MatDialog);
  private readonly notification = inject(NotificationService);

  protected readonly month = signal(currentMonth());
  protected readonly summary = signal<BudgetSummary | null>(null);
  /** v19.2 (R100 AC1): the month `summary` belongs to; another month never shows these numbers. */
  private summaryMonth = '';
  private readonly categories = signal<Category[]>([]);
  private request?: Subscription;
  private readonly toAdd = signal<string | null>(null);
  private waiting?: Subscription;

  protected readonly isOwner = this.auth.isOwner;
  protected readonly myId = computed(() => this.auth.userMe()?.user.id ?? null);

  protected readonly overall = computed(() => this.summary()?.overall ?? null);
  protected readonly items = computed(() => this.summary()?.items ?? []);
  protected readonly overCount = computed(() => this.items().filter((i) => i.status === 'danger').length);
  /** v17.2 (T308): the hero says "1 near limit" rather than "all on track" when a row is amber. */
  protected readonly nearCount = computed(() => this.items().filter((i) => i.status === 'warning').length);

  /** R8 AC6 (v8.4): words for "Overall has money left but Food is over" — null when there are no category budgets. */
  protected readonly catSummary = computed(() =>
    this.items().length ? categorySummary(this.items(), this.overall(), this.summary()?.totalSpent) : null,
  );
  protected readonly overSubject = overSubject;

  /** v17.2 (R77 AC2): the hero bar = Σ spent / Σ category budgets, with the server's levels (≥ 80% warning, > 100% over). */
  protected readonly heroPercent = computed(() => {
    const s = this.catSummary();
    return s && s.budgetTotal > 0 ? Math.round((s.spentTotal / s.budgetTotal) * 1000) / 10 : 0;
  });
  protected readonly heroStatus = computed<BudgetLevel>(() => {
    const p = this.heroPercent();
    return p > 100 ? 'danger' : p >= 80 ? 'warning' : 'ok';
  });

  /** The signed-in member first, then the others by name (as the server sorts them) — R15 AC4. */
  protected readonly members = computed(() => {
    const list = this.summary()?.members ?? [];
    const me = this.myId();
    return [...list.filter((m) => m.user.id === me), ...list.filter((m) => m.user.id !== me)];
  });
  protected readonly overMembers = computed(() => this.members().filter((m) => (m.balance ?? 0) < 0).length);
  protected readonly ownerName = computed(
    () => this.members().find((m) => m.user.role === 'owner')?.user.name ?? 'the group owner',
  );

  protected readonly transfers = computed(() => this.summary()?.transfers ?? []);
  protected readonly monthName = computed(() => new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(monthToDate(this.month())));
  protected readonly monthText = computed(() => monthLabel(this.month()));
  protected readonly finished = computed(() => this.month() < currentMonth());
  /** R98 AC4: I have a limit and so has somebody else. */
  protected readonly canTransfer = computed(() => {
    const [me, ...others] = this.members();
    return me?.user.id === this.myId() && me.baseLimit !== null && others.some((m) => m.baseLimit !== null && !m.left);
  });

  constructor() {
    // v19.0 (R98): a notification opens its month. A subscription: the tap can come while the page is open.
    // v20.4 (R112 AC3): then the month leaves the address, so the same link works again after the arrows were used.
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    // v24.1 (R120 AC14): Back shows the same month at the same place at once, then loads it again.
    const last = router.currentNavigation()?.trigger === 'popstate' ? this.budgetService.last() : null;
    if (last) {
      this.month.set(last.month);
      this.summary.set(last.summary);
      this.summaryMonth = last.month;
    }
    route
      .queryParamMap.pipe(
        map((q) => q.get('month')),
        filter((m) => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m <= currentMonth()),
        takeUntilDestroyed(),
      )
      .subscribe((m) => {
        this.month.set(m!);
        void router.navigate([], { relativeTo: route, queryParams: { month: null }, queryParamsHandling: 'merge', replaceUrl: true });
      });
    // v25.0 (R121 AC13): the recap's idea opens the form of that category, once this month's budgets are here.
    route
      .queryParamMap.pipe(
        map((q) => q.get('add')),
        filter((id) => !!id),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        this.toAdd.set(id);
        void router.navigate([], { relativeTo: route, queryParams: { add: null }, queryParamsHandling: 'merge', replaceUrl: true });
      });
    effect(() => {
      const id = this.toAdd();
      if (!id || !this.summary()) return;
      untracked(() => {
        this.toAdd.set(null);
        if (this.isOwner()) this.openDialog(undefined, id);
      });
    });
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.categoryService.getAll().subscribe((list) => this.categories.set(list));
    // Re-fetch whenever the month changes (spending is month-specific).
    effect(() => {
      this.month();
      untracked(() => this.load());
    });
  }

  protected readonly loadError = signal(false);

  protected load(): void {
    this.request?.unsubscribe(); // a newer month wins over a slower older request
    const month = this.month();
    if (this.summaryMonth !== month) this.summary.set(null);
    this.summaryMonth = month;
    this.loadError.set(false);
    this.request = this.budgetService.getStatus(month).subscribe({
      next: (s) => {
        this.summary.set(s);
        this.budgetService.last.set({ month, summary: s });
      },
      error: () => this.loadError.set(!this.summary()), // a failed refresh keeps what is on screen
    });
  }

  protected isMine(t: Transfer): boolean {
    return t.from.id === this.myId() || t.to.id === this.myId();
  }

  /** "Asha gave you", "You gave Asha", "Meena gave Asha". */
  protected transferTitle(t: Transfer): string {
    const name = (p: { id: string; name: string }, you: string) => (p.id === this.myId() ? you : p.name);
    return `${name(t.from, 'You')} gave ${name(t.to, 'you')}`;
  }

  /** Record a transfer, or change / delete an own one (R98 AC5). */
  protected openTransfer(transfer?: Transfer): void {
    TransferSheet.open(this.forms, { month: this.month(), summary: this.summary()!, transfer }).subscribe(() => this.load());
  }

  /** v19.8 (R106 AC8): both have left, so nobody else can take a wrong one away. Only deleting, no changing. */
  protected deleteLeftTransfer(t: Transfer): void {
    const [from, to] = [t.from.name, t.to.name];
    const closed = closedMonthTransferEffect(t, null, currentMonth(), (id) => (id === t.from.id ? from : to));
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this transfer?',
      message: [`${inrExact(t.amount)} from ${from} to ${to}. Both have left the group.`, ...closed].join(' '),
    })
      .pipe(filter(Boolean), switchMap(() => this.budgetService.deleteTransfer(t.id)))
      .subscribe({
        next: () => {
          this.notification.success('Transfer deleted');
          this.load();
        },
        error: () => this.load(), // message shown by the interceptor
      });
  }

  /** v19.6 (R104 AC3): "Only December · normally ₹9,000"; null while the later months have the same amount. */
  protected onlyText(amount: number | null, normal: number | null, nothing: string): string | null {
    if (this.finished() || amount === normal) return null;
    return `Only ${this.monthName()} · ${normal === null ? `${nothing} after that` : `normally ${inrExact(normal)}`}`;
  }

  /** Add or edit a category budget (owner only). */
  protected openDialog(existing?: BudgetStatus, categoryId?: string): void {
    // Tapped before the categories arrived: wait for them, or the form would say that every category has a budget.
    if (existing || this.categories().length) return this.showDialog(existing, categoryId);
    this.waiting?.unsubscribe(); // tapped twice → one form
    this.waiting = this.categoryService.getAll().subscribe((list) => {
      this.categories.set(list);
      this.showDialog(undefined, categoryId);
    });
  }

  private showDialog(existing?: BudgetStatus, categoryId?: string): void {
    const budgeted = this.items().map((i) => i.category!.id);
    BudgetDialog.open(this.forms, {
      month: this.month(),
      existing,
      categoryId: budgeted.includes(categoryId ?? '') ? undefined : categoryId,
      // R42 AC3 (v12): the not-counted category can't have a budget (its spending is never tracked).
      categories: this.categories().filter((c) => !c.notCounted),
      budgetedCategoryIds: budgeted,
    }).subscribe((result) =>
      this.afterForm(result, 'Budget', (amount, month, months) => this.budgetService.save({ categoryId: existing!.category!.id, amount, month, months })),
    );
  }

  /** Set / change / remove a member's limit (owner only). Reloads: the overall total changes too. */
  protected editLimit(member: MemberBudget): void {
    MemberLimitDialog.open(this.forms, { month: this.month(), member, isMe: member.user.id === this.myId() }).subscribe((result) =>
      this.afterForm(result, 'Limit', (amount, month, months) => this.budgetService.setMemberLimit(member.user.id, amount, month, months)),
    );
  }

  private afterForm(result: LimitFormResult | undefined, what: 'Budget' | 'Limit', put: PutAmount): void {
    if (!result) return;
    this.load();
    if (result === 'saved') return;
    // v17.2 (R77 AC4): "Budget removed · Undo", like an expense delete.
    this.notification
      .undo(`${what} removed`)
      .pipe(switchMap(() => putBack(result.removed, put)))
      .subscribe(() => {
        this.notification.success(`${what} restored`);
        this.load();
      });
  }
}

type PutAmount = (amount: number, month: string, months: LimitMonths) => Observable<unknown>;

/** Undo of a removal: the later months first (that clears the month's own amount), then the month if it had its own. */
function putBack({ month, months, previous, normal }: RemovedAmount, put: PutAmount): Observable<unknown> {
  const steps: Observable<unknown>[] = [];
  if (normal !== null && (months === 'on' || previous === normal)) steps.push(put(normal, month, 'on'));
  if (previous !== normal) steps.push(put(previous, month, 'only'));
  return concat(...steps).pipe(last());
}
