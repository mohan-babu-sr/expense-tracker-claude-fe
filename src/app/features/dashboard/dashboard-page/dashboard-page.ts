import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { DashboardService } from '../../../core/services/dashboard.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ExpenseFormDialog } from '../../../shared/components/expense-form-dialog/expense-form-dialog';
import { SalaryDialog } from '../../../shared/components/salary-dialog/salary-dialog';
import { Dashboard, Expense, MonthRecap } from '../../../shared/models';
import { BalancePipe } from '../../../shared/pipes/balance.pipe';
import { currentMonth, monthToDate } from '../../../shared/utils/date.utils';
import { RefreshService } from '../../../core/services/refresh.service';

/** Holds the `YYYY-MM` of the recap last dismissed on this device (R32 AC2). */
const RECAP_DISMISSED_KEY = 'recapDismissed';

function readRecapDismissed(): string | null {
  try {
    return localStorage.getItem(RECAP_DISMISSED_KEY);
  } catch {
    return null;
  }
}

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
})
export class DashboardPage {
  private readonly dashboardService = inject(DashboardService);
  private readonly dialog = inject(MatDialog);
  private readonly isMobile = inject(LayoutService).isMobile;
  private readonly balance = new BalancePipe();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly month = signal(currentMonth());
  protected readonly data = signal<Dashboard | null>(null);
  private request?: Subscription;

  /** R38 AC5: id of the expense just added — its row slides in (`.row--new`, styles.scss), then the mark clears. */
  protected readonly newId = signal<string | null>(null);
  private newTimer?: ReturnType<typeof setTimeout>;
  private markNew(id: string): void {
    clearTimeout(this.newTimer);
    this.newId.set(id);
    this.newTimer = setTimeout(() => this.newId.set(null), 1500);
  }

  /** R32: last month's recap (null outside days 1–7) and the month whose recap I closed on this device. */
  private readonly recap = signal<MonthRecap | null>(null);
  private readonly recapDismissed = signal<string | null>(readRecapDismissed());
  private recapRequest?: Subscription;
  /** The recap belongs to "now", so it's shown only while the dashboard is on the current month. */
  protected readonly visibleRecap = computed(() => {
    const r = this.recap();
    return r && this.month() === currentMonth() && r.month !== this.recapDismissed() ? r : null;
  });

  /** "November 2026" — also used in the salary banner. */
  protected readonly monthLabel = computed(() =>
    new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(monthToDate(this.month())),
  );

  /**
   * v5 greeting (R21 AC4). Laptop: "Hi Mohan · November 2026". Phone (v5.1): just "Hi Mohan" — the month picker
   * beside it already shows the month, and the short text lets greeting + picker share one row.
   */
  protected readonly subtitle = computed(() => {
    const first = this.auth.userMe()?.user.name.trim().split(/\s+/)[0];
    if (!first) return this.monthLabel();
    return this.isMobile() ? `Hi ${first}` : `Hi ${first} · ${this.monthLabel()}`;
  });

  /** R8 AC4 + R15 AC6: "Over budget: Food (110%), Overall (104%), Abhinaya (over by ₹200)". */
  protected readonly overBudgetText = computed(() => {
    const d = this.data();
    if (!d) return '';
    const budgets = d.overBudget.map((b) => `${b.category?.name ?? 'Overall'} (${b.percent}%)`);
    const members = d.overMembers.map((m) => `${m.user.name} (${this.balance.transform(m.balance).toLowerCase()})`);
    return [...budgets, ...members].join(', ');
  });

  /** "My balance" card only when at least one member has a limit (R15 AC6). */
  protected readonly hasLimits = computed(() => (this.data()?.members ?? []).some((m) => m.limit !== null));

  /** R17 AC4: banner while the signed-in member's salary for the dashboard month is missing. */
  protected readonly mySalaryMissing = computed(() => {
    const plan = this.data()?.plan;
    const me = this.auth.userMe()?.user.id;
    return !!plan?.started && !!me && plan.missing.some((u) => u.id === me);
  });

  constructor() {
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        this.markNew(e.id);
        this.load();
      });
    effect(() => {
      this.month();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.request = this.dashboardService.get(this.month()).subscribe((d) => this.data.set(d));
    // R32: only on the current month and not yet dismissed — reloaded with the page, so an edit to last month shows.
    if (this.month() === currentMonth() && this.recapDismissed() !== currentMonth()) {
      this.recapRequest?.unsubscribe();
      this.recapRequest = this.dashboardService.recap().subscribe((r) => this.recap.set(r));
    }
  }

  /** ✕ on the recap: hidden for that month on this device (R32 AC2). */
  protected dismissRecap(month: string): void {
    this.recapDismissed.set(month);
    try {
      localStorage.setItem(RECAP_DISMISSED_KEY, month);
    } catch {
      // storage blocked (private mode) — hidden until the next reload, which is fine
    }
  }

  protected enterSalary(): void {
    const me = this.auth.userMe()?.user;
    if (!me) return;
    SalaryDialog.open(this.dialog, { user: me, month: this.month(), amount: null, isMe: true })
      .pipe(filter(Boolean))
      .subscribe(() => this.load());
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
    ExpenseFormDialog.open(this.dialog, this.isMobile(), { expense })
      .pipe(filter(Boolean))
      .subscribe(() => this.load());
  }
}
