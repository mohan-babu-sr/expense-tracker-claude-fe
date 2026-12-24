import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { DashboardService } from '../../core/services/dashboard.service';
import { PushService } from '../../core/services/push.service';
import { SetupReturnService } from '../../core/services/setup-return.service';
import { AddExpenseFlow } from '../../shared/components/expense-form-dialog/add-expense-flow.service';
import { SalaryDialog } from '../../shared/components/salary-dialog/salary-dialog';
import { SetupStatus } from '../../shared/models';
import { currentMonth } from '../../shared/utils/date.utils';
import { celebrateOnce } from '../../shared/utils/motion';
import { readJson, readText, writeJson, writeText } from '../../shared/utils/storage';
import { DashboardLayoutService } from './dashboard-layout.service';
import { HomeMonth } from './home-month';
import { SetupStep, SetupStepId } from './setup-card/setup-card';

/**
 * v14.1 (R52 AC3): the checklist's state on this device, per group — 'open' (seen with steps left), 'done' (finished;
 * celebrated if it was seen open) or 'hidden' (Hide checklist). Missing = never shown here.
 */
type SetupState = 'open' | 'done' | 'hidden';
const stateKey = (groupId: string) => `expense-tracker.setup.${groupId}`;

/** v16.8 (R73 AC6): the steps I skipped on this device (per group). */
const skipKey = (groupId: string) => `expense-tracker.setup-skip.${groupId}`;

function readSkipped(groupId: string): SetupStepId[] {
  const v = readJson(skipKey(groupId));
  return Array.isArray(v) ? v.filter((x): x is SetupStepId => typeof x === 'string') : [];
}

function readState(groupId: string): SetupState | null {
  const v = readText(stateKey(groupId));
  return v === 'open' || v === 'done' || v === 'hidden' ? v : null;
}

/** Home's Get started checklist (R52): its steps, what each button does, and what this device remembers of it. */
@Injectable()
export class HomeSetup {
  private readonly dashboardService = inject(DashboardService);
  private readonly home = inject(HomeMonth);
  private readonly cardLayout = inject(DashboardLayoutService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly addFlow = inject(AddExpenseFlow);
  private readonly groupId = computed(() => this.auth.userMe()?.group?.id ?? '');

  /** R52: Get started — the group's / my steps from the server, step 6 from this device's notifications. */
  private readonly push = inject(PushService);
  private readonly setupReturn = inject(SetupReturnService);
  private readonly status = signal<SetupStatus | null>(null);
  private request?: Subscription;
  private readonly state = signal<SetupState | null>(null);
  private readonly skipped = signal<SetupStepId[]>([]);
  readonly celebrate = signal(false);
  readonly steps = computed<SetupStep[]>(() => {
    const s = this.status();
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
    const skipped = new Set(this.skipped());
    return rows.map((r) => ({ ...r, skipped: !r.done && skipped.has(r.id) })); // R73 AC6
  });
  /** R73 AC6: finished = every step done or skipped; confetti only when every step is really done. */
  private readonly allDone = computed(
    () => this.steps().length > 0 && this.steps().every((s) => s.done || s.skipped),
  );
  private readonly reallyDone = computed(() => this.steps().every((s) => s.done));

  /** The card is on Home: steps left, and not hidden here. */
  readonly shown = computed(() => this.steps().length > 0 && !this.allDone() && this.state() !== 'hidden');

  constructor() {
    // R52: the checklist's device state for this group, then its steps (not fetched once finished or hidden).
    effect(() => {
      const group = this.groupId();
      untracked(() => {
        this.state.set(group ? readState(group) : null);
        this.skipped.set(group ? readSkipped(group) : []);
      });
    });
    effect(() => {
      const want = this.cardLayout.shown().includes('setup') && !!this.groupId();
      const state = this.state();
      this.home.reloads();
      untracked(() => {
        this.request?.unsubscribe();
        if (!want || state === 'done' || state === 'hidden') return;
        this.request = this.dashboardService.setup().subscribe((st) => this.status.set(st));
      });
    });
    // R52 AC3: finished → confetti once (only if this device saw it unfinished) and the card goes for good.
    effect(() => {
      const steps = this.steps();
      const state = untracked(() => this.state());
      if (!steps.length || state === 'hidden' || state === 'done') return;
      const group = untracked(() => this.groupId());
      if (this.allDone()) {
        if (state === 'open' && this.reallyDone() && celebrateOnce(`setup:${group}`)) this.celebrate.set(true);
        untracked(() => this.saveState('done'));
      } else if (state === null) {
        untracked(() => this.saveState('open'));
      }
    });
  }

  /** R52: each step's button. */
  go(step: SetupStepId): void {
    switch (step) {
      case 'salary': {
        const me = this.auth.userMe()?.user;
        if (me) {
          SalaryDialog.open(this.dialog, { user: me, month: currentMonth(), amount: null, isMe: true })
            .pipe(filter(Boolean))
            .subscribe(() => this.home.reload());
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
  skip(step: SetupStepId, skip: boolean): void {
    const next = skip ? [...new Set([...this.skipped(), step])] : this.skipped().filter((s) => s !== step);
    this.skipped.set(next);
    writeJson(skipKey(this.groupId()), next);
  }

  /** ⋯ → Hide checklist (R52 AC3): gone on this device. */
  hide(): void {
    this.saveState('hidden');
  }

  private saveState(state: SetupState): void {
    this.state.set(state);
    writeText(stateKey(this.groupId()), state);
  }
}
