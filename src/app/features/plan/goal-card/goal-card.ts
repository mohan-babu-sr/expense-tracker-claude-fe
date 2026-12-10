import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { celebrateOnce } from '../../../shared/utils/motion';
import { SavingsGoal } from '../../../shared/models';
import { currentMonth } from '../../../shared/utils/date.utils';

/** Months from `a` to `b` (`YYYY-MM`), e.g. Dec 2026 → Jun 2027 = 6. */
function monthsFrom(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

/**
 * Plan → Savings: the group's one goal (R37 AC2–AC3, design §19.6) — an SVG progress ring + words.
 * Progress = overall savings (R19 AC4) ÷ target; the ring stops at 100%. With a target month: how much to save
 * each month (remaining ÷ months left INCLUDING the current one), or "Target month passed".
 * Empty state invites setting one. Edit / remove are events — the tab owns the dialogs and the API calls.
 */
@Component({
  selector: 'app-goal-card',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './goal-card.html',
  styleUrl: './goal-card.scss',
})
export class GoalCard {
  readonly goal = input.required<SavingsGoal | null>();
  readonly overall = input.required<number>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  /** Negative overall savings count as nothing saved towards the goal. */
  protected readonly saved = computed(() => Math.max(0, this.overall()));
  protected readonly reached = computed(() => {
    const g = this.goal();
    return !!g && this.overall() >= g.target;
  });
  /** Rounded DOWN, so it never says 100% before the goal is really reached. */
  protected readonly pct = computed(() => {
    const g = this.goal();
    if (!g || g.target <= 0) return 0;
    return this.reached() ? 100 : Math.min(99, Math.floor((this.saved() / g.target) * 100));
  });
  protected readonly remaining = computed(() => Math.max(0, (this.goal()?.target ?? 0) - this.saved()));

  /** Months left including the current one; ≤ 0 = the target month has passed; null = no target month. */
  protected readonly monthsLeft = computed(() => {
    const m = this.goal()?.targetMonth;
    return m ? monthsFrom(currentMonth(), m) + 1 : null;
  });
  protected readonly monthly = computed(() => {
    const left = this.monthsLeft();
    return left && left > 0 ? Math.ceil(this.remaining() / left) : null;
  });
  protected readonly passed = computed(() => {
    const left = this.monthsLeft();
    return left !== null && left <= 0;
  });

  /** R38 AC3: confetti the first time this goal (group + target) shows as reached on this device. */
  protected readonly celebrate = signal(false);

  constructor() {
    const auth = inject(AuthService);
    effect(() => {
      const g = this.goal();
      const reached = this.reached();
      untracked(() => {
        if (g && reached && celebrateOnce(`goal:${auth.userMe()?.user.groupId}:${g.target}`)) this.celebrate.set(true);
      });
    });
  }

  protected targetDate(month: string): Date {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m - 1, 1);
  }
}
