import { Component, computed, input, signal } from '@angular/core';
import { BudgetStatus, MemberBudget } from '../../../shared/models';

/** What is over this month (R118 AC2, v23.3; R8 AC4, R15 AC6): one line with the names; a tap shows by how much. */
@Component({
  selector: 'app-over-strip',
  standalone: false,
  templateUrl: './over-strip.html',
  styleUrl: './over-strip.scss',
})
export class OverStrip {
  readonly budgets = input.required<BudgetStatus[]>();
  readonly members = input.required<MemberBudget[]>();
  readonly month = input.required<string>();
  protected readonly open = signal(false);

  protected readonly rows = computed(() => [
    ...this.budgets().filter((b) => b.category || !this.isOneLimit(b)).map((b) => ({ name: b.category?.name ?? "Everyone's limits", of: b.budget, by: b.spent - b.budget })),
    ...this.members().map((m) => ({ name: m.user.name, of: m.limit ?? 0, by: -(m.balance ?? 0) })),
  ].sort((a, b) => b.by - a.by));
  /** Only one person has a limit: "Everyone's limits" would say the same again. */
  private isOneLimit(all: BudgetStatus): boolean {
    return this.members().length === 1 && this.members()[0].limit === all.budget;
  }
  protected readonly names = computed(() => this.rows().map((r) => r.name).join(', '));

  /** "3 budgets are over", "1 limit is over", "3 budgets and 1 limit are over". */
  protected readonly title = computed(() => {
    const budgets = this.budgets().filter((b) => b.category).length;
    const limits = this.rows().length - budgets;
    const say = (n: number, what: string) => (n ? [`${n} ${what}${n === 1 ? '' : 's'}`] : []);
    return `${[...say(budgets, 'budget'), ...say(limits, 'limit')].join(' and ')} ${budgets + limits === 1 ? 'is' : 'are'} over`;
  });
}
