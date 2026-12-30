import { Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { MemberBudget } from '../../../shared/models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { currentMonth, monthToDate } from '../../../shared/utils/date.utils';
import { wholePercent } from '../../../shared/utils/percent';

const inr = new InrCurrencyPipe();
const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/** "Safe to spend today" (R15 AC6 v8.3): whole rupees per day for the days left, today included. */
export interface SafeToSpend {
  perDay: number;
  days: number;
  /** R43 AC2 (v12): muted line under the chips about upcoming payments; null = none. */
  dueNote: string | null;
}

/**
 * "My limit" (R118 AC4, v23.3; R15 AC6): first what is safe for me to spend a day, then my bar and what is left; below it the
 * other members. Another month: what was left over. Home only shows it when somebody has a limit.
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


  /** The big number: a day, or what is left / over; null without a limit of my own. */
  protected readonly big = computed(() => {
    const m = this.me();
    if (!m || m.limit === null || m.balance === null) return null;
    const month = monthFmt.format(monthToDate(this.month()));
    const amount = Math.abs(m.balance);
    if (this.month() !== currentMonth()) return { amount, over: m.balance < 0, unit: m.balance < 0 ? 'over' : 'left over', sub: `at the end of ${month}` };
    if (m.balance < 0) return { amount, over: true, unit: 'over', sub: `more than my limit for ${month}` };
    const s = this.safeToSpend();
    if (!s) return { amount: 0, over: false, unit: 'left', sub: `my limit for ${month} is used up` };
    return { amount: s.perDay, over: false, unit: s.days === 1 ? 'today' : 'a day', sub: 'safe for me to spend' };
  });

  /** "₹2,000 given to Ravi · ₹3,000 from Asha" (R98 AC6). */
  protected readonly moved = computed(() =>
    (this.me()?.transfers ?? []).map((t) => `${inr.transform(Math.abs(t.amount))} ${t.amount < 0 ? 'given to' : 'from'} ${t.user.name}`).join(' · '),
  );

  protected width(m: MemberBudget): number {
    return Math.max(0, Math.min(100, m.percent ?? 0));
  }

  protected barText(m: MemberBudget): string {
    return `${wholePercent(m.percent ?? 0)}% of ${m.user.id === this.myId() ? 'my' : `${m.user.name}'s`} limit used`;
  }
}
