import { Component, computed, input, output } from '@angular/core';
import { Dashboard } from '../../../shared/models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { currentMonth, monthToDate, todayIso } from '../../../shared/utils/date.utils';
import { wholePercent } from '../../../shared/utils/percent';
import { isDarkTheme } from '../chart-utils';

const inr = new InrCurrencyPipe();
const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/**
 * The top card (R118 AC3, v23.3, design §77; the limits part since R68 AC2): what is left of everybody's limits, the bar with
 * today's mark, and three small numbers. Without limits it shows what was spent. All from GET /dashboard.
 */
@Component({
  selector: 'app-summary-cards',
  standalone: false,
  templateUrl: './summary-cards.html',
  styleUrl: './summary-cards.scss',
})
export class SummaryCards {
  readonly data = input.required<Dashboard>();
  readonly recap = output<void>();
  /** v25.0 (R121 AC14): a finished month with expenses has a recap. */
  protected readonly hasRecap = computed(() => this.data().month < currentMonth() && this.data().totalSpent > 0);

  private readonly isNow = computed(() => this.data().month === currentMonth());
  protected readonly monthName = computed(() => monthFmt.format(monthToDate(this.data().month)));

  private readonly days = computed(() => {
    const [y, mo] = this.data().month.split('-').map(Number);
    return new Date(y, mo, 0).getDate();
  });
  /** Today counts, as in the safe amount a day. Another month: all its days. */
  protected readonly daysTile = computed(() => {
    if (!this.isNow()) return { n: this.days(), text: 'days' };
    const n = this.days() - Number(todayIso().slice(8)) + 1;
    return { n, text: n === 1 ? 'day left' : 'days left' };
  });

  /** Everybody's limits against what was spent; null without limits. */
  protected readonly left = computed(() => {
    const d = this.data();
    const limits = d.members.reduce((sum, m) => sum + (m.limit ?? 0), 0);
    if (limits <= 0) return null;
    const rest = Math.round((limits - d.totalSpent) * 100) / 100;
    return { limits, over: rest < 0, amount: Math.abs(rest) };
  });

  protected readonly headline = computed(() => {
    const l = this.left();
    const now = this.isNow();
    const what = !l ? 'spent' : l.over ? 'over the limits' : now ? 'left to spend' : 'left over';
    const text = `${what} in ${this.monthName()}`;
    return this.data().members.length > 1 ? `Everyone: ${text}` : text[0].toUpperCase() + text.slice(1);
  });

  /** The bar: the limits used, and for this month how much of it has gone (R39 AC2). */
  protected readonly pace = computed(() => {
    const l = this.left();
    if (!l) return null;
    const spent = this.data().totalSpent;
    const used = (spent / l.limits) * 100;
    const words = `${inr.transform(spent)} of ${inr.transform(l.limits)} spent, ${wholePercent(used)}%`;
    const bar = { fill: Math.min(100, used), over: l.over };
    if (!this.isNow()) return { ...bar, marker: null, text: `${wholePercent(used)}% of all limits was used`, aria: words };
    const gone = (Number(todayIso().slice(8)) / this.days()) * 100;
    const month = `${Math.round(gone)}% of the month gone`;
    return {
      ...bar,
      marker: gone,
      text: `${wholePercent(used)}% used, ${month} (${isDarkTheme() ? 'white' : 'black'} line)`,
      aria: `${words}; ${month}`,
    };
  });

  /** Only a group that keeps money out of its totals has this number (R42 AC8). */
  protected readonly notCounted = computed(() => {
    const n = this.data().notCounted;
    return n && (n.used || n.amount > 0) ? n.amount : null;
  });
}
