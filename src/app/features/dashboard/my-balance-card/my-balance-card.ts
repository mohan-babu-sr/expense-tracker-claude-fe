import { Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { STATUS_TEXT } from '../../../shared/components/budget-progress/budget-progress';
import { MemberBudget } from '../../../shared/models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { currentMonth } from '../../../shared/utils/date.utils';

const inr = new InrCurrencyPipe();

/** "Safe to spend today" (R15 AC6 v8.3): whole rupees per day for the days left, today included. */
export interface SafeToSpend {
  perDay: number;
  days: number;
  /** R43 AC2 (v12): muted line under the chips about upcoming payments; null = none. */
  dueNote: string | null;
}

/**
 * "My balance" (R15 AC6): the signed-in member's balance for the dashboard month (big number + progress),
 * and a compact list of the other members' balances. v11 (R39 AC4, design §20.3): each number once — big balance,
 * "spent of limit", one bar, a status chip + Safe to spend chip; others as avatar · name · bar · balance rows. The dashboard only shows it when a limit is set.
 * Follows the dashboard month because the members' rows come from GET /dashboard?month=.
 */
@Component({
  selector: 'app-my-balance-card',
  standalone: false,
  templateUrl: './my-balance-card.html',
  styleUrl: './my-balance-card.scss',
})
export class MyBalanceCard {
  readonly members = input.required<MemberBudget[]>();
  /** The dashboard month (YYYY-MM) — "Safe to spend" only makes sense for the current one. */
  readonly month = input.required<string>();
  /** R43 AC2 (v12): the family's open Upcoming items due by month end (dashboard `dueThisMonth`). */
  readonly due = input(0);

  private readonly auth = inject(AuthService);
  private readonly myId = computed(() => this.auth.userMe()?.user.id ?? null);

  protected readonly me = computed(() => this.members().find((m) => m.user.id === this.myId()) ?? null);

  /**
   * R15 AC6 v8.3: balance ÷ days left in the month. Today counts (you can still spend today), so on the 30th of a
   * 30-day month days = 1. Rounded DOWN — a "safe" figure should never be a rupee more than you have.
   * null → line hidden: another month, no limit, or nothing left (the big number already says "Over by").
   */
  protected readonly safeToSpend = computed<SafeToSpend | null>(() => {
    const m = this.me();
    if (!m || m.limit === null || m.balance === null || m.balance <= 0 || this.month() !== currentMonth()) return null;
    const today = new Date();
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const days = daysInMonth - today.getDate() + 1;

    // R43 AC2 (design §21.6): the member's own choice; nothing due → behaves like "ignore".
    const mode = this.auth.safeToSpend();
    const due = this.due();
    const dueText = inr.transform(due);
    if (mode === 'ignore' || due <= 0) return { perDay: Math.floor(m.balance / days), days, dueNote: null };
    if (mode === 'show') return { perDay: Math.floor(m.balance / days), days, dueNote: `${dueText} due before month end` };
    const left = m.balance - due; // 'subtract'
    return left > 0
      ? { perDay: Math.floor(left / days), days, dueNote: `After setting aside ${dueText} due before month end` }
      : { perDay: 0, days, dueNote: `${dueText} due before month end — more than your balance` };
  });
  protected readonly others = computed(() => this.members().filter((m) => m.user.id !== this.myId() && !m.left));

  /** The API sends one decimal (24.3); the chip shows whole percent. */
  protected pct(m: MemberBudget): number {
    return Math.round(m.percent ?? 0);
  }

  /** Same words + icons as the Budgets page bars (R8 AC3, NFR5). */
  protected status(m: MemberBudget): { icon: string; label: string } {
    return m.status ? STATUS_TEXT[m.status] : { icon: 'remove', label: 'No limit' };
  }
}
