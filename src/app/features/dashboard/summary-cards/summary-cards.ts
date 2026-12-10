import { Component, computed, input } from '@angular/core';
import { Dashboard } from '../../../shared/models';
import { InrCurrencyPipe } from '../../../shared/pipes/inr-currency.pipe';
import { currentMonth, monthToDate, todayIso } from '../../../shared/utils/date.utils';

/** "Oct" (whole month), "1 Nov" (only the 1st) or "1–4 Nov" (days 1…toDay) — R7 AC1 v10. */
function compareToLabel(month: string, toDay: number | null, fmt: Intl.DateTimeFormat): string {
  const name = fmt.format(monthToDate(month));
  if (toDay === null) return name;
  return toDay === 1 ? `1 ${name}` : `1–${toDay} ${name}`;
}

type PaceStatus = 'on' | 'ahead' | 'over' | 'under';

const PACE: Record<PaceStatus, { label: string; icon: string }> = {
  on: { label: 'On pace', icon: 'check_circle' },
  ahead: { label: 'Ahead of pace', icon: 'speed' },
  over: { label: 'Over budget', icon: 'error' },
  under: { label: 'Within budget', icon: 'check_circle' },
};

/** "Ahead of pace" only when spending runs this many percentage points ahead of the month (avoids day-1 noise). */
const PACE_SLACK = 5;

export interface Pace {
  budget: number;
  spent: number;
  percent: number;
  /** Bar width, 0–100. */
  fill: number;
  /** Share of the month gone (current month only). */
  marker: number | null;
  status: PaceStatus;
  label: string;
  icon: string;
  dayText: string | null;
  aria: string;
}

/**
 * Summary for the selected month — v11 (R39 AC1–AC3, AC6, design §20.2): one indigo hero with the total, the change
 * vs last month (hidden when there is nothing to compare), count + daily average, and the spending pace: the family
 * budget (sum of members' limits) used vs the share of the month gone. All from GET /dashboard.
 * Laptop: hero | My balance side by side; phone: stacked.
 */
@Component({
  selector: 'app-summary-cards',
  standalone: false,
  templateUrl: './summary-cards.html',
  styleUrl: './summary-cards.scss',
})
export class SummaryCards {
  readonly data = input.required<Dashboard>();
  /** v8.1 (R21 AC4): the page projects the My balance card beside the hero. */
  readonly hasBalance = input(false);

  private readonly monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'long' });
  private readonly shortFmt = new Intl.DateTimeFormat('en-IN', { month: 'short' });
  private readonly inr = new InrCurrencyPipe();

  protected readonly monthName = computed(() => this.monthFmt.format(monthToDate(this.data().month)));

  /**
   * Spending UP is bad news, DOWN is good — shown with an arrow AND words (NFR5).
   * v10 (R7 AC1): the current month is compared with the same days of last month → "7.2% more than 1–4 Nov".
   * v11 (R39 AC1): null (no pill) when last month had nothing to compare.
   */
  protected readonly change = computed(() => {
    const { changeVsPrevPct: pct, compareTo } = this.data();
    if (pct === null) return null;
    const prev = compareToLabel(compareTo.month, compareTo.toDay, this.shortFmt);
    if (pct === 0) return { icon: 'trending_flat', text: `Same as ${prev}` };
    const up = pct > 0;
    return {
      icon: up ? 'trending_up' : 'trending_down',
      text: `${Math.abs(pct)}% ${up ? 'more' : 'less'} than ${prev}`,
    };
  });

  /** Current month: "Day 4 of 31"; other months: null. */
  protected readonly dayText = computed(() => {
    const month = this.data().month;
    if (month !== currentMonth()) return null;
    const [y, mo] = month.split('-').map(Number);
    return `Day ${Number(todayIso().slice(8))} of ${new Date(y, mo, 0).getDate()}`;
  });

  /**
   * Spending pace (R39 AC2). Current month: bar = family budget used, marker = share of the month gone.
   * Past month: used vs budget only. No limits anywhere, or a future month → null (only the day line, if any).
   */
  protected readonly pace = computed<Pace | null>(() => {
    const d = this.data();
    const cur = currentMonth();
    if (d.month > cur) return null;
    const budget = d.members.reduce((sum, m) => sum + (m.limit ?? 0), 0);
    if (!budget) return null;

    const isCurrent = d.month === cur;
    const [y, mo] = d.month.split('-').map(Number);
    const daysInMonth = new Date(y, mo, 0).getDate();
    const day = isCurrent ? Number(todayIso().slice(8)) : daysInMonth;
    const used = (d.totalSpent / budget) * 100;
    const share = (day / daysInMonth) * 100;
    const status: PaceStatus = used > 100 ? 'over' : !isCurrent ? 'under' : used > share + PACE_SLACK ? 'ahead' : 'on';
    const percent = Math.round(used);
    const { label, icon } = PACE[status];
    const words = `${this.inr.transform(d.totalSpent)} of ${this.inr.transform(budget)} family budget used, ${percent}%`;
    return {
      budget,
      spent: d.totalSpent,
      percent,
      fill: Math.min(100, used),
      marker: isCurrent ? share : null,
      status,
      label,
      icon,
      dayText: this.dayText(),
      aria: isCurrent ? `${words}; ${Math.round(share)}% of the month gone. ${label}.` : `${words}. ${label}.`,
    };
  });
}
