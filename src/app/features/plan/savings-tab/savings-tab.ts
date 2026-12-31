import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter, switchMap } from 'rxjs';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { sourceOption } from '../../../shared/constants';
import { ExtraIncome, Savings, SavingsGoal, SavingsMonth, Withdrawal } from '../../../shared/models';
import { monthToDate } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { ExtraIncomeDialog } from '../extra-income-dialog/extra-income-dialog';
import { FormWindow } from '../../../shared/components/form/form-window';
import { FinishedGoalsSheet } from '../finished-goals-sheet/finished-goals-sheet';
import { GoalDialog } from '../goal-dialog/goal-dialog';
import { GoalParty } from '../goal-party/goal-party';
import { ShareOutSheet } from '../share-out-sheet/share-out-sheet';
import { WithdrawalDialog } from '../withdrawal-dialog/withdrawal-dialog';
import { SalaryPrivacyService } from '../../../shared/privacy/salary-privacy.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RefreshService } from '../../../core/services/refresh.service';

/**
 * Plan → Savings (R19 AC3–AC6, R20):
 *  - overall savings = actual savings of every finished month + extra income − withdrawals
 *    (each month starts at ₹0; extra income counts at once),
 *  - extra income (parents, bonus, gift…): add (any member) and delete with confirmation,
 *  - this month so far (joins the total when the month ends),
 *  - one history row per month since the plan started, newest first,
 *  - withdrawals: record (any member) and delete with confirmation.
 */
@Component({
  selector: 'app-savings-tab',
  standalone: false,
  templateUrl: './savings-tab.html',
  styleUrl: './savings-tab.scss',
})
export class SavingsTab {
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly forms = inject(FormWindow);
  /** R22: "Salary ₹ ••••" in Month by month until the PIN is entered (same state as the Month tab). */
  protected readonly privacy = inject(SalaryPrivacyService);
  protected readonly hidden = computed(() => !this.privacy.revealed());

  protected readonly savings = signal<Savings | null>(null);
  /** v13.3 (UX-PLAN-001): first load failed → error state with Try again. */
  protected readonly loadError = signal(false);
  /** Celebrated here already: an answer on its way may still ask for it. */
  private readonly cheered = new Set<string>();
  private partyOpen = false;
  protected readonly monthDate = monthToDate;
  protected readonly sourceOption = sourceOption;

  constructor() {
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.load();
  }

  protected load(): void {
    this.loadError.set(false);
    this.planService.getSavings().subscribe({
      next: (s) => this.show(s),
      error: () => this.loadError.set(!this.savings()),
    });
  }

  protected withdraw(use?: SavingsGoal): void {
    const s = this.savings();
    if (!s) return;
    WithdrawalDialog.open(this.forms, { savings: s, use })
      .pipe(filter(Boolean))
      .subscribe((updated) => this.show(updated));
  }

  /** History bar (v5.1): share of the month's salary saved, 0–100. A short month shows a small red stub. */
  protected sharePct(m: SavingsMonth): number {
    if (m.salaryTotal <= 0) return 0;
    if (m.actual < 0) return 6;
    return Math.min(100, Math.round((m.actual / m.salaryTotal) * 100));
  }

  // ---- Savings goals (R37; several since v26.2, R127, design §83.6) ----
  protected openGoal(goal: SavingsGoal | null): void {
    const s = this.savings();
    if (!s) return;
    GoalDialog.open(this.forms, { goal, pot: s.pot })
      .pipe(filter(Boolean))
      .subscribe((result) => (result === 'delete' ? this.removeGoal(goal!) : this.show(result)));
  }

  protected useGoal(use: SavingsGoal): void {
    this.withdraw(use);
  }

  protected shareOut(): void {
    ShareOutSheet.open(this.forms, this.savings()!)
      .pipe(filter(Boolean))
      .subscribe((updated) => this.show(updated));
  }

  protected openFinished(): void {
    FinishedGoalsSheet.open(this.forms, this.savings()!.finished)
      .pipe(filter(Boolean))
      .subscribe((result) => ('id' in result ? this.removeGoal(result) : this.show(result)));
  }

  private removeGoal(g: SavingsGoal): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this goal?',
      message: g.saved > 0 ? `${g.name}. The ${inrExact(g.saved)} in it stay in your savings, not in a goal.` : `${g.name}. Your savings stay as they are.`,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.planService.deleteGoal(g.id)),
      )
      .subscribe(() => {
        this.notification.success('Goal deleted');
        this.load();
      });
  }

  /** New numbers, then what there is to celebrate (AC8), one after the other. */
  private show(savings: Savings): void {
    this.savings.set(savings);
    const next = savings.goals.find((g) => g.cheer && !this.cheered.has(g.id + g.cheer));
    if (!next || this.partyOpen) return;
    this.partyOpen = true;
    this.cheered.add(next.id + next.cheer);
    this.planService.cheered(next.id).subscribe({ error: () => undefined });
    GoalParty.open(this.dialog, next).subscribe((use) => {
      this.partyOpen = false;
      if (use) this.useGoal(next);
      else this.show(this.savings()!);
    });
  }

  protected addExtra(): void {
    const start = this.savings()?.planStartMonth;
    if (!start) return;
    ExtraIncomeDialog.open(this.forms, { planStartMonth: start })
      .pipe(filter(Boolean))
      .subscribe((updated) => this.show(updated));
  }

  protected removeExtra(e: ExtraIncome): void {
    const label = e.note ? `${this.sourceOption(e.source).label} · ${e.note}` : this.sourceOption(e.source).label;
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this extra income?',
      message: `${label} · ${inrExact(e.amount)} — it comes out of the overall savings.`,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.planService.deleteExtraIncome(e.id)),
      )
      .subscribe(() => {
        this.notification.success('Extra income deleted');
        this.load();
      });
  }

  protected goalOf(w: Withdrawal): string | null {
    return this.savings()?.goals.find((g) => g.id === w.goalId)?.name ?? null;
  }

  protected remove(w: Withdrawal): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this withdrawal?',
      message: `${w.reason} · ${inrExact(w.amount)} — the amount goes back ${this.goalOf(w) ? `into ${this.goalOf(w)}` : 'into the overall savings'}.`,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.planService.deleteWithdrawal(w.id)),
      )
      .subscribe(() => {
        this.notification.success('Withdrawal deleted');
        this.load();
      });
  }
}
