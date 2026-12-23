import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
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
import { Dashboard, Expense, Insight, MonthRecap, RunningTotals, SetupStatus } from '../../../shared/models';
import { BalancePipe } from '../../../shared/pipes/balance.pipe';
import { currentMonth, monthLabel, monthToDate } from '../../../shared/utils/date.utils';
import { RefreshService } from '../../../core/services/refresh.service';
import { CustomiseDialog } from '../customise-dialog/customise-dialog';
import { pairCards } from '../dashboard-cards';
import { DashboardLayoutService } from '../dashboard-layout.service';
import { SetupStep, SetupStepId } from '../setup-card/setup-card';
import { PushService } from '../../../core/services/push.service';
import { AddExpenseFlow } from '../../../shared/components/expense-form-dialog/add-expense-flow.service';
import { celebrateOnce } from '../../../shared/utils/motion';
import { SetupReturnService } from '../../../core/services/setup-return.service';
import { takeFirstRun } from '../../../shared/utils/first-run';
import { MonthRecapDialog } from '../month-recap-dialog/month-recap-dialog';
import { FirstRunSheet } from '../../../shared/components/first-run-sheet/first-run-sheet';

/** Until v17.8: the recap closed on this device (R32 AC2). The card is gone (R84 AC7) → the key is removed. */
const OLD_RECAP_KEY = 'recapDismissed';
/** `?recap=` of a recap notification. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/** v14.1 (R49 AC4): insight keys I closed, per group and month, on this device. */
const insightsKey = (groupId: string, month: string) => `expense-tracker.insights.${groupId}.${month}`;

function readKeys(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * v14.1 (R52 AC3): the checklist's state on this device, per group — 'open' (seen with steps left), 'done' (finished;
 * celebrated if it was seen open) or 'hidden' (Hide checklist). Missing = never shown here.
 */
type SetupState = 'open' | 'done' | 'hidden';
const setupKey = (groupId: string) => `expense-tracker.setup.${groupId}`;

/** v16.8 (R73 AC6): the steps I skipped on this device (per group). */
const setupSkipKey = (groupId: string) => `expense-tracker.setup-skip.${groupId}`;

function readSkipped(groupId: string): SetupStepId[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(setupSkipKey(groupId)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is SetupStepId => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function readSetupState(groupId: string): SetupState | null {
  try {
    const v = localStorage.getItem(setupKey(groupId));
    return v === 'open' || v === 'done' || v === 'hidden' ? v : null;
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
  private readonly layout = inject(LayoutService);
  private readonly isMobile = this.layout.isMobile;
  /** v16.7 (R72 AC5): the phone's Customise button sits on the page header's title row. */
  protected readonly isPhone = this.layout.isPhone;
  private readonly balance = new BalancePipe();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotificationService);
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly cardLayout = inject(DashboardLayoutService);
  private readonly addFlow = inject(AddExpenseFlow);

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

  /** R38 AC3: "November" after closing the recap of a month with nothing over budget (once per month, this device). */
  protected readonly celebrateRecap = signal('');

  /** Bumped by pull to refresh, Add, salary and edits: every loader below re-runs (design §25.6). */
  private readonly reloads = signal(0);
  private reload(): void {
    this.reloads.update((n) => n + 1);
  }

  /** R49: this month's insights (only fetched while the card is shown — a hidden card costs no request). */
  private readonly insights = signal<Insight[]>([]);
  private insightsRequest?: Subscription;
  private readonly groupId = computed(() => this.auth.userMe()?.group?.id ?? '');
  private readonly dismissedInsights = signal<string[]>([]);
  protected readonly visibleInsights = computed(() => {
    const closed = new Set(this.dismissedInsights());
    return this.insights().filter((i) => !closed.has(i.key));
  });

  /** R50: running totals for "This month vs last" (fetched only while that card is shown). */
  protected readonly running = signal<RunningTotals | null>(null);
  private runningRequest?: Subscription;
  private runningMonth = '';

  /** R52: Get started — the group's / my steps from the server, step 6 from this device's notifications. */
  private readonly push = inject(PushService);
  private readonly setupReturn = inject(SetupReturnService);
  private readonly setupStatus = signal<SetupStatus | null>(null);
  private setupRequest?: Subscription;
  private readonly setupState = signal<SetupState | null>(null);
  private readonly skippedSteps = signal<SetupStepId[]>([]);
  protected readonly celebrateSetup = signal(false);
  protected readonly setupSteps = computed<SetupStep[]>(() => {
    const s = this.setupStatus();
    if (!s) return [];
    const rows: Omit<SetupStep, 'skipped'>[] = [
      // v16.2 (R67 AC2): each button says what it does.
      { id: 'salary', label: 'Enter your salary for this month', action: 'Enter salary', done: s.salary },
      { id: 'expense', label: 'Add your first expense', action: 'Add expense', done: s.firstExpense },
      // Only the owner can set them (R15); a member would open a page without the button (v18.2, R89 AC10).
      ...(this.auth.isOwner() ? [{ id: 'limits' as const, label: 'Set monthly limits', action: 'Set limits', done: s.limits }] : []),
      { id: 'regular', label: 'Add regular payments', action: 'Add payments', done: s.regular },
      { id: 'goal', label: 'Set a savings goal', action: 'Set a goal', done: s.goal },
    ];
    // Step 6 only where this browser can show notifications (R52 AC1) — and the server can send them.
    if (this.push.state() !== 'unsupported' && this.push.state() !== 'unavailable') {
      rows.push({ id: 'reminders', label: 'Turn on reminders', action: 'Turn on', done: this.push.state() === 'on' });
    }
    const skipped = new Set(this.skippedSteps());
    return rows.map((r) => ({ ...r, skipped: !r.done && skipped.has(r.id) })); // R73 AC6
  });
  /** R73 AC6: finished = every step done or skipped; confetti only when every step is really done. */
  private readonly setupAllDone = computed(
    () => this.setupSteps().length > 0 && this.setupSteps().every((s) => s.done || s.skipped),
  );
  private readonly setupReallyDone = computed(() => this.setupSteps().every((s) => s.done));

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

  /**
   * v14.1 (R51, design §25.6): the cards that render now — this device's order, minus the hidden ones and the ones
   * with nothing to show (no limits, no insights, Get started done) — paired so a lone half card takes the full row.
   */
  private readonly present = computed(() => {
    const d = this.data();
    if (!d) return [];
    const has: Record<string, boolean> = {
      balance: this.hasLimits(),
      insights: this.visibleInsights().length > 0,
      setup: this.setupSteps().length > 0 && !this.setupAllDone() && this.setupState() !== 'hidden',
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
    try {
      localStorage.removeItem(OLD_RECAP_KEY);
    } catch {
      // storage blocked: nothing was kept either
    }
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
      .subscribe(() => this.reload());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe((e) => {
        this.markNew(e.id);
        this.reload();
      });
    effect(() => {
      this.month();
      this.reloads();
      untracked(() => this.load());
    });
    // R49: insights for the current month while the card is on (switching it on in Customise fetches them).
    effect(() => {
      const month = this.month();
      const want = this.cardLayout.shown().includes('insights') && month === currentMonth();
      this.reloads();
      untracked(() => this.loadInsights(want ? month : null));
    });
    // R50: running totals for the selected month while the card is on.
    effect(() => {
      const month = this.month();
      const want = this.cardLayout.shown().includes('trends'); // v17.0: running totals live in Trends
      this.reloads();
      untracked(() => {
        this.runningRequest?.unsubscribe();
        if (!want) return this.running.set(null);
        // Keep the old chart while the new month loads only if it is the same month (a refresh); else clear it.
        if (this.running() && this.runningMonth !== month) this.running.set(null);
        this.runningMonth = month;
        this.runningRequest = this.dashboardService.running(month).subscribe((r) => this.running.set(r));
      });
    });
    // R52: the checklist's device state for this group, then its steps (not fetched once finished or hidden).
    effect(() => {
      const group = this.groupId();
      untracked(() => {
        this.setupState.set(group ? readSetupState(group) : null);
        this.skippedSteps.set(group ? readSkipped(group) : []);
      });
    });
    effect(() => {
      const want = this.cardLayout.shown().includes('setup') && !!this.groupId();
      const state = this.setupState();
      this.reloads();
      untracked(() => {
        this.setupRequest?.unsubscribe();
        if (!want || state === 'done' || state === 'hidden') return;
        this.setupRequest = this.dashboardService.setup().subscribe((st) => this.setupStatus.set(st));
      });
    });
    // R52 AC3: finished → confetti once (only if this device saw it unfinished) and the card goes for good.
    effect(() => {
      const steps = this.setupSteps();
      const state = untracked(() => this.setupState());
      if (!steps.length || state === 'hidden' || state === 'done') return;
      const group = untracked(() => this.groupId());
      if (this.setupAllDone()) {
        if (state === 'open' && this.setupReallyDone() && celebrateOnce(`setup:${group}`)) this.celebrateSetup.set(true);
        untracked(() => this.saveSetupState('done'));
      } else if (state === null) {
        untracked(() => this.saveSetupState('open'));
      }
    });
    // R67 AC1: right after creating a group, "How a month works" once (the flag is taken before opening).
    effect(() => {
      const me = this.auth.userMe();
      if (me?.kind !== 'user' || !me.group) return;
      untracked(() => {
        if (!takeFirstRun(me.user.id)) return;
        FirstRunSheet.open(this.dialog, this.bottomSheet, this.layout.navMode() === 'bar', { groupName: me.group!.name })
          .pipe(filter((result) => result === 'salary'))
          .subscribe(() => this.setupGo('salary'));
      });
    });
    effect(() => {
      const group = this.groupId();
      const month = this.month();
      untracked(() => this.dismissedInsights.set(group ? readKeys(insightsKey(group, month)) : []));
    });
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.request = this.dashboardService.get(this.month()).subscribe((d) => this.data.set(d));
  }

  private loadInsights(month: string | null): void {
    this.insightsRequest?.unsubscribe();
    if (!month) {
      this.insights.set([]);
      return;
    }
    this.insightsRequest = this.dashboardService.insights(month).subscribe((items) => this.insights.set(items));
  }

  /** R52: each step's button. */
  protected setupGo(step: SetupStepId): void {
    switch (step) {
      case 'salary': {
        const me = this.auth.userMe()?.user;
        if (me) {
          SalaryDialog.open(this.dialog, { user: me, month: currentMonth(), amount: null, isMe: true })
            .pipe(filter(Boolean))
            .subscribe(() => this.reload());
        }
        return;
      }
      case 'expense':
        this.addFlow.open().subscribe(); // the form announces the new expense → added$ → reload
        return;
      // R67 AC2: these leave Home → "Back to Get started" at the top of the next page.
      case 'limits':
        this.setupReturn.leaveHome();
        this.router.navigate(['/budgets']);
        return;
      case 'regular':
      case 'goal':
        this.setupReturn.leaveHome();
        this.router.navigate(['/plan'], { queryParams: { tab: step === 'regular' ? 'regular' : 'savings' } });
        return;
      case 'reminders':
        // R73 AC6: straight to the Notifications dialog (it handles turn on / blocked / install on iPhone first)
        this.setupReturn.leaveHome();
        this.router.navigate(['/settings'], { queryParams: { tab: 'money', open: 'notifications' } });
        return;
    }
  }

  /** R73 AC6: Skip / Undo a step — kept on this device for this group. */
  protected skipSetup(step: SetupStepId, skip: boolean): void {
    const next = skip ? [...new Set([...this.skippedSteps(), step])] : this.skippedSteps().filter((s) => s !== step);
    this.skippedSteps.set(next);
    try {
      localStorage.setItem(setupSkipKey(this.groupId()), JSON.stringify(next));
    } catch {
      // storage blocked: kept for this visit
    }
  }

  /** ⋯ → Hide checklist (R52 AC3): gone on this device. */
  protected hideSetup(): void {
    this.saveSetupState('hidden');
  }

  private saveSetupState(state: SetupState): void {
    this.setupState.set(state);
    try {
      localStorage.setItem(setupKey(this.groupId()), state);
    } catch {
      // storage blocked: kept for this visit
    }
  }

  /** ✕ on an insight (R49 AC4): hidden for the rest of the month on this device. */
  protected dismissInsight(key: string): void {
    const keys = [...this.dismissedInsights(), key];
    this.dismissedInsights.set(keys);
    try {
      localStorage.setItem(insightsKey(this.groupId(), this.month()), JSON.stringify(keys));
    } catch {
      // storage blocked: hidden until the next reload
    }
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
    CustomiseDialog.open(this.dialog, this.bottomSheet, this.layout.navMode() === 'bar');
  }

  protected enterSalary(): void {
    const me = this.auth.userMe()?.user;
    if (!me) return;
    SalaryDialog.open(this.dialog, { user: me, month: this.month(), amount: null, isMe: true })
      .pipe(filter(Boolean))
      .subscribe(() => this.reload());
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
      .subscribe(() => this.reload());
  }
}
