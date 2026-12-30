import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { DashboardService } from '../../core/services/dashboard.service';
import { PushService } from '../../core/services/push.service';
import { SetupReturnService } from '../../core/services/setup-return.service';
import { AddExpenseFlow } from '../../shared/components/expense-form-dialog/add-expense-flow.service';
import { FormWindow } from '../../shared/components/form/form-window';
import { SalaryDialog } from '../../shared/components/salary-dialog/salary-dialog';
import { SetupStatus, SetupStepId, UserSetup } from '../../shared/models';
import { currentMonth } from '../../shared/utils/date.utils';
import { celebrateOnce } from '../../shared/utils/motion';
import { readJson, readText, removeKey, writeJson, writeText } from '../../shared/utils/storage';
import { DashboardLayoutService } from './dashboard-layout.service';
import { HomeMonth } from './home-month';
import { SetupStep } from './setup-card/setup-card';

/**
 * The checklist's state (R52 AC3): 'open' (seen with steps left), 'done' (finished; celebrated if it was seen open) or 'hidden' (Hide
 * checklist). null = never shown. v19.7 (R105, design §64): kept with the account, so a new device doesn't ask again.
 */
type SetupState = UserSetup['state'];
interface Kept {
  state: SetupState | null;
  skipped: SetupStepId[];
}

/** On the device: what was kept before v19.7, or what could not be saved yet. */
const stateKey = (groupId: string) => `expense-tracker.setup.${groupId}`;
const skipKey = (groupId: string) => `expense-tracker.setup-skip.${groupId}`;

const STEP_IDS: readonly string[] = ['salary', 'expense', 'limits', 'regular', 'goal', 'reminders'] satisfies SetupStepId[];

/** null = nothing on this device. */
function readDevice(groupId: string): Kept | null {
  const v = readText(stateKey(groupId));
  const state = v === 'open' || v === 'done' || v === 'hidden' ? v : null;
  const steps = readJson(skipKey(groupId));
  const skipped = Array.isArray(steps) ? steps.filter((x): x is SetupStepId => STEP_IDS.includes(x)) : [];
  return state || skipped.length ? { state, skipped } : null;
}

/** AC3: finished or hidden anywhere beats open; skips are added up. */
function join(account: Kept | null, device: Kept): Kept {
  const closed = [account?.state, device.state].find((s) => s === 'done' || s === 'hidden');
  return { state: closed ?? account?.state ?? device.state, skipped: [...new Set([...(account?.skipped ?? []), ...device.skipped])] };
}

/** Home's Get started checklist (R52): its steps, what each button does, and how this member left it. */
@Injectable()
export class HomeSetup {
  private readonly dashboardService = inject(DashboardService);
  private readonly home = inject(HomeMonth);
  private readonly cardLayout = inject(DashboardLayoutService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly forms = inject(FormWindow);
  private readonly addFlow = inject(AddExpenseFlow);
  private readonly groupId = computed(() => this.auth.userMe()?.group?.id ?? '');

  /** R52: Get started — the group's / my steps from the server, step 6 from this device's notifications. */
  private readonly push = inject(PushService);
  private readonly setupReturn = inject(SetupReturnService);
  private readonly status = signal<SetupStatus | null>(null);
  private request?: Subscription;
  private saving?: Subscription;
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
    // R52: how the list was left for this group, then its steps (not fetched once finished or hidden).
    effect(() => {
      const group = this.groupId();
      untracked(() => {
        const mine = this.auth.userMe()?.user.setup;
        const account = mine && mine.groupId === group ? mine : null;
        const device = group ? readDevice(group) : null;
        const kept = device ? join(account, device) : account;
        this.state.set(kept?.state ?? null);
        this.skipped.set(kept?.skipped ?? []);
        if (device) this.save();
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
    // R52 AC3: finished → confetti once (only if it was seen unfinished) and the card goes for good.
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
          SalaryDialog.open(this.forms, { user: me, month: currentMonth(), amount: null, isMe: true })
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

  /** R73 AC6: Skip / Undo a step. */
  skip(step: SetupStepId, skip: boolean): void {
    this.skipped.update((list) => (skip ? [...new Set([...list, step])] : list.filter((s) => s !== step)));
    this.save();
  }

  /** ⋯ → Hide checklist (R52 AC3): gone, on every device (R105 AC2). */
  hide(): void {
    this.saveState('hidden');
  }

  private saveState(state: SetupState): void {
    this.state.set(state);
    this.save();
  }

  /** To the account. The device has it until that worked: an offline Skip is tried again the next time Home opens. */
  private save(): void {
    const group = this.groupId();
    const kept = { state: this.state() ?? 'open', skipped: this.skipped() };
    writeText(stateKey(group), kept.state);
    writeJson(skipKey(group), kept.skipped);
    this.saving?.unsubscribe(); // only the latest counts
    this.saving = this.dashboardService.saveSetup(kept).subscribe({
      next: (setup) => {
        this.auth.patchUser({ setup });
        removeKey(stateKey(group));
        removeKey(skipKey(group));
      },
      error: () => this.auth.patchUser({ setup: { groupId: group, ...kept } }), // for this visit
    });
  }
}
