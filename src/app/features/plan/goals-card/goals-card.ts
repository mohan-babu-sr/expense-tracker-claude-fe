import { Component, computed, input, output } from '@angular/core';
import { Savings, SavingsGoal } from '../../../shared/models';
import { currentMonth, monthLabel } from '../../../shared/utils/date.utils';
import { rupees } from '../../../shared/utils/amount-text';
import { amountsHidden } from '../../../shared/utils/privacy';
import { savePerMonth } from '../goal-pace';

/**
 * Plan › Savings: the goals and the money that isn't in one (v26.2, R127, design §83.6). A tap on a goal edits it. The tab owns the
 * dialogs and the API calls.
 */
@Component({
  selector: 'app-goals-card',
  standalone: false,
  templateUrl: './goals-card.html',
  styleUrl: './goals-card.scss',
})
export class GoalsCard {
  readonly savings = input.required<Savings>();
  readonly add = output<void>();
  readonly edit = output<SavingsGoal>();
  readonly use = output<SavingsGoal>();
  readonly share = output<void>();
  readonly finished = output<void>();

  protected readonly pot = computed(() => this.savings().pot);
  /** Full goals take nothing more, so there may be nothing to share out to. */
  protected readonly canShare = computed(() => this.goals().some((g) => !g.reached));

  protected readonly goals = computed(() =>
    this.savings().goals.map((g) => {
      const reached = g.saved >= g.target;
      // Rounded down: never 100 % before it is reached.
      const pct = reached ? 100 : Math.max(0, Math.floor((g.saved / g.target) * 100));
      return { goal: g, reached, pct, line: this.lineOf(g, reached) };
    }),
  );

  private lineOf(g: SavingsGoal, reached: boolean): string {
    if (reached || !g.targetMonth) return '';
    const month = monthLabel(g.targetMonth);
    if (g.targetMonth < currentMonth()) return `${month} has passed`;
    const perMonth = savePerMonth(g.target, g.saved, g.targetMonth);
    return perMonth === null ? '' : `Save ${amountsHidden() ? '₹ ••••' : rupees(perMonth)} a month to have it by ${month}`;
  }
}
