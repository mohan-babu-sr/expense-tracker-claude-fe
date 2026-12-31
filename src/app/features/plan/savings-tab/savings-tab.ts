import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter, switchMap } from 'rxjs';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { sourceOption } from '../../../shared/constants';
import { ExtraIncome, Savings, SavingsMonth, Withdrawal } from '../../../shared/models';
import { monthToDate } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { ExtraIncomeDialog } from '../extra-income-dialog/extra-income-dialog';
import { FormWindow } from '../../../shared/components/form/form-window';
import { GoalDialog } from '../goal-dialog/goal-dialog';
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
      next: (s) => this.savings.set(s),
      error: () => this.loadError.set(!this.savings()),
    });
  }

  protected withdraw(): void {
    const s = this.savings();
    if (!s) return;
    WithdrawalDialog.open(this.forms, { overall: s.overall })
      .pipe(filter(Boolean))
      .subscribe((updated) => this.savings.set(updated));
  }

  /** History bar (v5.1): share of the month's salary saved, 0–100. A short month shows a small red stub. */
  protected sharePct(m: SavingsMonth): number {
    if (m.salaryTotal <= 0) return 0;
    if (m.actual < 0) return 6;
    return Math.min(100, Math.round((m.actual / m.salaryTotal) * 100));
  }

  /** R37: set (no goal yet) or edit the group's goal. */
  protected editGoal(): void {
    const s = this.savings();
    if (!s) return;
    GoalDialog.open(this.forms, { goal: s.goal, overall: s.overall })
      .pipe(filter(Boolean))
      .subscribe((result) => (result === 'delete' ? this.removeGoal() : this.savings.set(result)));
  }

  protected removeGoal(): void {
    const g = this.savings()?.goal;
    if (!g) return;
    ConfirmDialog.open(this.dialog, {
      title: 'Remove the savings goal?',
      message: `${g.name} · ${inrExact(g.target)} — your savings stay as they are.`,
      confirmText: 'Remove',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.planService.deleteGoal()),
      )
      .subscribe(() => {
        this.notification.success('Goal removed');
        this.load();
      });
  }

  protected addExtra(): void {
    const start = this.savings()?.planStartMonth;
    if (!start) return;
    ExtraIncomeDialog.open(this.forms, { planStartMonth: start })
      .pipe(filter(Boolean))
      .subscribe((updated) => this.savings.set(updated));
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

  protected remove(w: Withdrawal): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this withdrawal?',
      message: `${w.reason} · ${inrExact(w.amount)} — the amount goes back into the overall savings.`,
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
