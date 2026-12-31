import { HttpErrorResponse } from '@angular/common/http';
import { Component, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subscription, filter, map } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthService } from '../../../core/services/auth.service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ExpenseFormDialog } from '../../../shared/components/expense-form-dialog/expense-form-dialog';
import { FormWindow } from '../../../shared/components/form/form-window';
import { SalaryDialog } from '../../../shared/components/salary-dialog/salary-dialog';
import { Dashboard, Expense, MonthRecap, RunningTotals } from '../../../shared/models';
import { currentMonth, daysUntil, monthLabel, monthToDate } from '../../../shared/utils/date.utils';
import { RefreshService } from '../../../core/services/refresh.service';
import { CustomiseDialog } from '../customise-dialog/customise-dialog';
import { SpentLink } from '../category-chart/category-chart';
import { layOut } from '../dashboard-cards';
import { DashboardLayoutService } from '../dashboard-layout.service';
import { HomeMonth } from '../home-month';
import { HomeSetup } from '../home-setup';
import { removeKey } from '../../../shared/utils/storage';
import { celebrateOnce } from '../../../shared/utils/motion';
import { takeFirstRun } from '../../../shared/utils/first-run';
import { underBudget } from '../../../shared/utils/recap';
import type { RecapResult } from '../../recap/open-month-recap';
import { FirstRunSheet } from '../../../shared/components/first-run-sheet/first-run-sheet';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/** Until v17.8: the recap closed on this device (R32 AC2). The card is gone (R84 AC7) → the key is removed. */
const OLD_RECAP_KEY = 'recapDismissed';
/** `?recap=` of a recap notification, `?month=` of the Year page. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const dayMonth = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

/**
 * Home (R7, R118): the month, what is over, the top card and this device's cards. Everything except the running total comes from
 * ONE request (GET /api/dashboard?month=), so all numbers on the page fit together.
 */
@Component({
  selector: 'app-dashboard-page',
  standalone: false,
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
  providers: [HomeMonth, HomeSetup],
})
export class DashboardPage {
  private readonly dashboardService = inject(DashboardService);
  private readonly injector = inject(Injector);
  private readonly dialog = inject(MatDialog);
  private readonly forms = inject(FormWindow);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly layout = inject(LayoutService);
  /** v16.7 (R72 AC5): the phone's Customise button sits on the page header's title row. */
  protected readonly isPhone = this.layout.isPhone;
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotificationService);
  private readonly cardLayout = inject(DashboardLayoutService);

  private readonly home = inject(HomeMonth);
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

  protected readonly isNow = computed(() => this.month() === currentMonth());
  protected readonly monthName = computed(() => monthName.format(monthToDate(this.month())));
  /** "November 2026", in the salary banner. */
  protected readonly monthLabel = computed(() => monthLabel(this.month()));

  /** My limit only when at least one member has a limit (R15 AC6). */
  protected readonly hasLimits = computed(() => (this.data()?.members ?? []).some((m) => m.limit !== null));

  /** The cards shown now, in this device's order without the hidden ones and the ones with nothing to show, and their widths. */
  protected readonly cells = computed(() => {
    if (!this.data()) return [];
    const has: Record<string, boolean> = { balance: this.hasLimits(), setup: this.setup.shown() };
    return layOut(this.cardLayout.shown().filter((id) => has[id] ?? true), this.layout.navMode());
  });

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
    // v25.0 (R121 AC3): "Open October" on the Year page. Off the address again, so the arrows and the link don't disagree.
    inject(ActivatedRoute)
      .queryParamMap.pipe(
        map((q) => q.get('month')),
        filter((m) => !!m && MONTH.test(m) && m <= currentMonth()),
        takeUntilDestroyed(),
      )
      .subscribe((m) => {
        this.month.set(m!);
        void this.router.navigate([], { queryParams: { month: null }, queryParamsHandling: 'merge', replaceUrl: true });
      });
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
    this.recap(month);
  }

  /** v25.0 (R121 AC14): also the button in the top card of a finished month. */
  protected recap(month: string): void {
    const gone = () => this.notify.error('That recap is no longer available');
    if (!MONTH.test(month)) return gone();
    this.dashboardService.recap(month).subscribe({
      next: (recap) => (recap ? void this.openRecap(recap) : gone()),
      // 400 = not a finished month; anything else is a connection / server problem
      error: (err: HttpErrorResponse) => (err.status === 400 ? gone() : this.notify.error(errorMessage(err))),
    });
  }

  /** The window is loaded when it is opened (design §80.5). "See November on Home" moves Home to that month. */
  private async openRecap(recap: MonthRecap): Promise<void> {
    if (this.recapOpen) return; // tapped twice
    this.recapOpen = true;
    try {
      const { openMonthRecap } = await import('../../recap/open-month-recap');
      this.watchRecap(recap, openMonthRecap(this.injector, recap));
    } catch {
      this.recapOpen = false;
      this.notify.error("Couldn't open the recap. Check your connection and try again");
    }
  }
  private recapOpen = false;

  private watchRecap(recap: MonthRecap, closed: Observable<RecapResult | undefined>): void {
    closed.subscribe((result) => {
      this.recapOpen = false;
      if (result === 'see') this.month.set(recap.month);
      else if (result) void this.router.navigate([result.path], { queryParams: result.query });
      if (recap.isLatest && underBudget(recap) && celebrateOnce(`recap:${recap.month}`)) this.celebrateRecap.set(monthName.format(monthToDate(recap.month)));
    });
  }

  /** R51: a dialog on tablet / laptop, a bottom sheet on the phone. */
  protected customise(): void {
    CustomiseDialog.open(this.popups);
  }

  protected enterSalary(): void {
    const me = this.auth.userMe()?.user;
    if (!me) return;
    SalaryDialog.open(this.forms, { user: me, month: this.month(), amount: null, isMe: true })
      .pipe(filter(Boolean))
      .subscribe(() => this.home.reload());
  }

  /** R36 AC2, R118 AC5: a row of Spent by → Expenses with that filter and Home's month. */
  protected showExpenses(link: SpentLink): void {
    this.router.navigate(['/expenses'], { queryParams: { ...link, month: this.month() } });
  }

  /** "Today" / "Yesterday" / "27 Dec". */
  protected dayOf(e: Expense): string {
    const date = e.date.slice(0, 10);
    const days = daysUntil(date);
    return days === 0 ? 'Today' : days === -1 ? 'Yesterday' : dayMonth.format(new Date(`${date}T00:00:00`));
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
