import { Component, computed, input } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { RunningTotals } from '../../../shared/models';
import { currentMonth, monthToDate } from '../../../shared/utils/date.utils';
import { amountsHidden } from '../../../shared/utils/privacy';
import { formatInr, formatInrShort, resolveThemeColor, withAlpha } from '../chart-utils';

const short = new Intl.DateTimeFormat('en-IN', { month: 'short' });
const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/** The sentence above the chart (R50 AC2–AC3), in parts so the amounts go through the (privacy-aware) pipe. */
interface Summary {
  total: number;
  /** "by 9 Dec" (current month) or "in November" (a finished month). */
  when: string;
  /** null = no data for the previous month. */
  diff: { amount: number; word: 'less than' | 'more than' | 'the same as'; when: string } | null;
  noDataFor: string;
}

/**
 * v14.1 "This month vs last" (R50, design §25.6): running total of counted spending per day — this month solid up
 * to today, the previous month dashed for its whole length, the family budget (Σ member limits) dotted. The same
 * Chart.js setup as the trend chart; the numbers are also in the sentence and a screen-reader summary (NFR5).
 */
@Component({
  selector: 'app-running-total-card',
  standalone: false,
  templateUrl: './running-total-card.html',
  styleUrl: './running-total-card.scss',
})
export class RunningTotalCard {
  readonly data = input.required<RunningTotals>();
  readonly month = input.required<string>();
  /** v17.0 (§35.5): inside the Trends card — no card surface or title of its own (the tab names it). */
  readonly embedded = input(false);

  private readonly primary = resolveThemeColor('--mat-sys-primary');
  private readonly previousColor = resolveThemeColor('--mat-sys-on-surface-variant', '#44474e');
  private readonly budgetColor = resolveThemeColor('--mat-sys-tertiary', '#855300');
  private readonly textColor = resolveThemeColor('--mat-sys-on-surface-variant', '#44474e');
  private readonly gridColor = resolveThemeColor('--mat-sys-outline-variant', '#c4c6d0');

  protected readonly monthShort = computed(() => short.format(monthToDate(this.month())));
  protected readonly prevShort = computed(() => this.data().previousLabel);

  protected readonly summary = computed<Summary>(() => {
    const { current, previous, previousMonth } = this.data();
    const isCurrent = this.month() === currentMonth();
    const day = current.length;
    const total = current.at(-1) ?? 0;
    const when = isCurrent ? `by ${day} ${this.monthShort()}` : `in ${long.format(monthToDate(this.month()))}`;
    let diff: Summary['diff'] = null;
    if (previous) {
      // Current month: the same day of last month (capped at its length); finished month: whole vs whole.
      const prevDay = isCurrent ? Math.min(day, previous.length) : previous.length;
      const prevTotal = previous[prevDay - 1] ?? 0;
      const d = Math.round((total - prevTotal) * 100) / 100;
      diff = {
        amount: Math.abs(d),
        word: d < 0 ? 'less than' : d > 0 ? 'more than' : 'the same as',
        when: isCurrent ? `by ${prevDay} ${this.prevShort()}` : `in ${long.format(monthToDate(previousMonth))}`,
      };
    }
    return { total, when, diff, noDataFor: this.prevShort() };
  });

  protected readonly chartData = computed<ChartConfiguration<'line'>['data']>(() => {
    const { days, current, previous, budget } = this.data();
    const length = Math.max(days, previous?.length ?? 0);
    const datasets: ChartConfiguration<'line'>['data']['datasets'] = [
      {
        label: this.monthShort(),
        data: current,
        borderColor: this.primary,
        backgroundColor: withAlpha(this.primary, 0.12),
        fill: 'origin',
        borderWidth: 3,
        pointRadius: 0,
        pointHoverRadius: 4,
        cubicInterpolationMode: 'monotone', // a running total never dips — a plain curve would overshoot
      },
    ];
    if (previous) {
      datasets.push({
        label: this.prevShort(),
        data: previous,
        borderColor: this.previousColor,
        borderDash: [6, 4],
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 3,
        cubicInterpolationMode: 'monotone', // a running total never dips — a plain curve would overshoot
        fill: false,
      });
    }
    if (budget !== null) {
      datasets.push({
        label: 'Group limit',
        data: Array.from({ length }, () => budget),
        borderColor: this.budgetColor,
        borderDash: [2, 4],
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
      });
    }
    return { labels: Array.from({ length }, (_, i) => String(i + 1)), datasets };
  });

  protected readonly options = computed<ChartConfiguration<'line'>['options']>(() => {
    amountsHidden(); // R48: new options when privacy flips → ticks and tooltips redraw (masked)
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false }, // the legend is HTML under the chart (swatches with the same dashes)
        tooltip: {
          callbacks: {
            title: (items) => `Day ${items[0].label}`,
            label: (ctx) => ` ${ctx.dataset.label}: ${formatInr(ctx.parsed.y ?? 0)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { color: this.textColor, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
        },
        y: {
          beginAtZero: true,
          grid: { color: this.gridColor },
          border: { display: false },
          ticks: { color: this.textColor, maxTicksLimit: 4, callback: (v) => formatInrShort(Number(v)) },
        },
      },
    };
  });

  /** Screen readers: the picture in words (R50 AC4). */
  protected readonly previousTotal = computed(() => this.data().previous?.at(-1) ?? null);
}
