import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, filter, map } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ExpenseFormDialog } from '../../../shared/components/expense-form-dialog/expense-form-dialog';
import { SalaryDialog } from '../../../shared/components/salary-dialog/salary-dialog';
import { Dashboard, Expense, MonthRecap, RunningTotals } from '../../../shared/models';
import { BalancePipe } from '../../../shared/pipes/balance.pipe';
import { monthLabel, monthToDate } from '../../../shared/utils/date.utils';
import { RefreshService } from '../../../core/services/refresh.service';
import { CustomiseDialog } from '../customise-dialog/customise-dialog';
import { pairCards } from '../dashboard-cards';
import { DashboardLayoutService } from '../dashboard-layout.service';
import { HomeInsights } from '../home-insights';
import { HomeMonth } from '../home-month';
import { HomeSetup } from '../home-setup';
import { removeKey } from '../../../shared/utils/storage';
import { celebrateOnce } from '../../../shared/utils/motion';
import { takeFirstRun } from '../../../shared/utils/first-run';
import { MonthRecapDialog } from '../month-recap-dialog/month-recap-dialog';
import { FirstRunSheet } from '../../../shared/components/first-run-sheet/first-run-sheet';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/** Until v17.8: the recap closed on this device (R32 AC2). The card is gone (R84 AC7) → the key is removed. */
const OLD_RECAP_KEY = 'recapDismissed';
/** `?recap=` of a recap notification. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/**
 * Dashboard (R7, R8 AC4, R15 AC6): month picker, over-budget banner, summary cards, my balance, doughnut by category,
 * 6-month bar chart and the 5 most recent expenses. Everything comes from ONE request
 * (GET /api/dashboard?month=), so all numbers on the page are consistent with each other.
 */
@Component({
  selector: 'app-dashboard-page',
  standalone: false,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
  providers: [HomeMonth, HomeInsights, HomeSetup],
})
export class DashboardPage {
  private readonly dashboardService = inject(DashboardService);
  private readonly dialog = inject(MatDialog);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly layout = inject(LayoutService);
  private readonly isMobile = this.layout.isMobile;
  /** v16.7 (R72 AC5): the phone's Customise button sits on the page header's title row. */
  protected readonly isPhone = this.layout.isPhone;
  private readonly balance = new BalancePipe();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotificationService);
  private readonly cardLayout = inject(DashboardLayoutService);

  private readonly home = inject(HomeMonth);
  protected readonly insights = inject(HomeInsights);
  protected readonly setup = inject(HomeSetup);
  protected readonly month = this.home.month;
  protected readonly data = signal<Dashboard | null>(null);
  /** v19.2 (R100 AC1): the month `data` belongs to; another month never shows these numbers. */
  private dataMonth = '';
  protected readonly loadError = signal(false);
  private request?: Subscription;

  /** R38 AC5: id of the expense just added — its row slides in (`.row--new`, styles.scss), then the mark clears. */
  protected readonly newId = signal<string | null>(null);
  private newTimer?: ReturnType<typeof setTimeout>;
  private markNew(id: string): void {
    clearTimeout(this.newTimer);
    this.newId.set(id);
    this.newTimer = setTimeout(() => this.newId.set(null), 1500);
  }

  /** R38 AC3: "November" after closing the recap of a month with nothing over budget (once per month, this device). */
  protected readonly celebrateRecap = signal('');

  /** R50: running totals for "This month vs last" (fetched only while that card is shown). */
  protected readonly running = signal<RunningTotals | null>(null);
  private runningRequest?: Subscription;
  private runningMonth = '';

  /** "November 2026" — also used in the salary banner. */
  protected readonly monthLabel = computed(() => monthLabel(this.month()));

  /**
   * v5 greeting (R21 AC4). Laptop: "Hi Mohan · November 2026". Phone (v5.1): just "Hi Mohan" — the month picker
   * beside it already shows the month, and the short text lets greeting + picker share one row.
   */
  protected readonly subtitle = computed(() => {
    const first = this.auth.userMe()?.user.name.trim().split(/\s+/)[0];
    if (!first) return this.monthLabel();
    return this.isMobile() ? `Hi ${first}` : `Hi ${first} · ${this.monthLabel()}`;
  });

  /** R8 AC4 + R15 AC6: "Over budget: Food (110%), Group limits (104%), Abhinaya (over by ₹200)". */
  protected readonly overBudgetText = computed(() => {
    const d = this.data();
    if (!d) return '';
    const budgets = d.overBudget.map((b) => `${b.category?.name ?? 'Group limits'} (${b.percent}%)`);
    const members = d.overMembers.map((m) => `${m.user.name} (${this.balance.transform(m.balance).toLowerCase()})`);
    return [...budgets, ...members].join(', ');
  });

  /** "My balance" card only when at least one member has a limit (R15 AC6). */
  protected readonly hasLimits = computed(() => (this.data()?.members ?? []).some((m) => m.limit !== null));

  /**
   * v14.1 (R51, design §25.6): the cards that render now — this device's order, minus the hidden ones and the ones
   * with nothing to show (no limits, no insights, Get started done) — paired so a lone half card takes the full row.
   */
  private readonly present = computed(() => {
    const d = this.data();
    if (!d) return [];
    const has: Record<string, boolean> = {
      balance: this.hasLimits(),
      insights: this.insights.visible().length > 0,
      setup: this.setup.shown(),
    };
    return this.cardLayout.shown().filter((id) => has[id] ?? true);
  });

  /** My balance beside the hero (the v8.1 layout) while it is the first card shown; else it is an ordinary card. */
  protected readonly balanceBesideHero = computed(() => this.present()[0] === 'balance');

  protected readonly cells = computed(() => pairCards(this.present().filter((id) => !(id === 'balance' && this.balanceBesideHero()))));

  /** R17 AC4: banner while the signed-in member's salary for the dashboard month is missing. */
  protected readonly mySalaryMissing = computed(() => {
    const plan = this.data()?.plan;
    const me = this.auth.userMe()?.user.id;
    return !!plan?.started && !!me && plan.missing.some((u) => u.id === me);
  });

  constructor() {
    removeKey(OLD_RECAP_KEY);
    // v17.9 (R84 AC7, design §44.5): a recap notification (phone or list) → its recap popup. A subscription, not a
    // snapshot: the tap can come while Home is already open.
    inject(ActivatedRoute)
      .queryParamMap.pipe(
        map((q) => q.get('recap')),
        filter((m) => m !== null),
        takeUntilDestroyed(),
      )
      .subscribe((m) => this.showRecap(m));
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.home.reload());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        this.markNew(e.id);
        this.home.reload();
      });
    effect(() => {
      this.month();
      this.home.reloads();
      untracked(() => this.load());
    });
    // R50: running totals for the selected month while the card is on.
    effect(() => {
      const month = this.month();
      const want = this.cardLayout.shown().includes('trends'); // v17.0: running totals live in Trends
      this.home.reloads();
      untracked(() => {
        this.runningRequest?.unsubscribe();
        if (!want) return this.running.set(null);
        // Keep the old chart while the new month loads only if it is the same month (a refresh); else clear it.
        if (this.running() && this.runningMonth !== month) this.running.set(null);
        this.runningMonth = month;
        this.runningRequest = this.dashboardService.running(month).subscribe((r) => this.running.set(r));
      });
    });
    // R67 AC1: right after creating a group, "How a month works" once (the flag is taken before opening).
    effect(() => {
      const me = this.auth.userMe();
      if (me?.kind !== 'user' || !me.group) return;
      untracked(() => {
        if (!takeFirstRun(me.user.id)) return;
        FirstRunSheet.open(this.popups, { groupName: me.group!.name })
          .pipe(filter((result) => result === 'salary'))
          .subscribe(() => this.setup.go('salary'));
      });
    });
  }

  protected load(): void {
    this.request?.unsubscribe();
    const month = this.month();
    if (this.dataMonth !== month) this.data.set(null);
    this.dataMonth = month;
    this.loadError.set(false);
    this.request = this.dashboardService.get(month).subscribe({
      next: (d) => this.data.set(d),
      error: () => this.loadError.set(!this.data()), // a failed refresh keeps what is on screen
    });
  }

  /** R84 AC7: takes `?recap=` off the address (a reload or Back must not open it again), then opens that month's recap. */
  private showRecap(month: string): void {
    void this.router.navigate([], { queryParams: { recap: null }, queryParamsHandling: 'merge', replaceUrl: true });
    const gone = () => this.notify.error('That recap is no longer available');
    if (!MONTH.test(month)) return gone();
    this.dashboardService.recap(month).subscribe({
      next: (recap) => (recap ? this.openRecap(recap) : gone()),
      // 400 = older than the server gives out; anything else is a connection / server problem
      error: (err: HttpErrorResponse) => (err.status === 400 ? gone() : this.notify.error(errorMessage(err))),
    });
  }

  /** v16.3 (R68 AC4): the recap in full; "See <Month> on Home" moves Home to that month. */
  private openRecap(recap: MonthRecap): void {
    MonthRecapDialog.open(this.dialog, recap, this.layout.navMode() === 'bar').subscribe((result) => {
      if (result === 'see') this.month.set(recap.month);
      const over = recap.overBudget.length + recap.overMembers.length;
      if (!over && celebrateOnce(`recap:${recap.month}`)) this.celebrateRecap.set(monthName.format(monthToDate(recap.month)));
    });
  }

  /** R51: a dialog on tablet / laptop, a bottom sheet on the phone. */
  protected customise(): void {
    CustomiseDialog.open(this.popups);
  }

  protected enterSalary(): void {
    const me = this.auth.userMe()?.user;
    if (!me) return;
    SalaryDialog.open(this.dialog, { user: me, month: this.month(), amount: null, isMe: true })
      .pipe(filter(Boolean))
      .subscribe(() => this.home.reload());
  }

  /** R36 AC2: a category on the chart → Expenses filtered to it and to the dashboard's month (design §19.5). */
  protected openCategory(categoryId: string): void {
    this.router.navigate(['/expenses'], { queryParams: { category: categoryId, month: this.month() } });
  }

  /** R36 AC4: a calendar day → Expenses for just that day. */
  protected openDay(date: string): void {
    this.router.navigate(['/expenses'], { queryParams: { date } });
  }

  /** Tap a recent expense → edit it; numbers refresh after saving (R3 AC2). */
  protected onEdit(expense: Expense): void {
    ExpenseFormDialog.open(this.dialog, this.layout.fullScreenForms(), { expense })
      .pipe(filter(Boolean))
      .subscribe(() => this.home.reload());
  }
}
