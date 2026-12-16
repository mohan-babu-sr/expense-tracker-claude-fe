import { Component, computed, input } from '@angular/core';
import { Chart, ChartConfiguration, Plugin } from 'chart.js';
import { MonthAmount } from '../../../shared/models';
import { monthToDate } from '../../../shared/utils/date.utils';
import { formatInr, formatInrShort, isDarkTheme, resolveThemeColor, withAlpha } from '../chart-utils';
import { amountsHidden } from '../../../shared/utils/privacy';

const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'short' });
const monthYear = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });

/** Always show at least this many months, even when the earlier ones are empty (R39 AC5). */
const MIN_MONTHS = 3;

/** Options for the two small plugins below, read per chart (`options.plugins.trendExtras`). */
interface TrendExtras {
  /** Dashed line at this value; null = none. */
  average: number | null;
  labelColor: string;
  lineColor: string;
  font: string;
}

/**
 * Amount above each bar + the dashed average line (R39 AC5, design §20.5). A tiny inline Chart.js plugin instead of
 * chartjs-plugin-datalabels / -annotation: two short drawings don't justify two dependencies.
 */
const trendExtras: Plugin<'bar'> = {
  id: 'trendExtras',
  afterDatasetsDraw(chart: Chart<'bar'>) {
    const opts = (chart.options.plugins as { trendExtras?: TrendExtras }).trendExtras;
    if (!opts) return;
    const { ctx, chartArea, scales } = chart;
    ctx.save();
    ctx.font = opts.font;
    ctx.fillStyle = opts.labelColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const values = chart.data.datasets[0].data as number[];
    chart.getDatasetMeta(0).data.forEach((bar, i) => {
      if (values[i] > 0) ctx.fillText(formatInrShort(values[i]), bar.x, bar.y - 4);
    });
    if (opts.average !== null) {
      const y = scales['y'].getPixelForValue(opts.average);
      ctx.strokeStyle = opts.lineColor;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      // No text on the line (it would cross a bar) — the stats line's dashed swatch is its legend.
    }
    ctx.restore();
  },
};

/**
 * Bar chart: total spending per month, oldest → newest (R7 AC3). v11 (R39 AC5, design §20.5): months before the
 * first one with spending are dropped (at least 3 shown); amounts on the bars; a dashed line at the average of the
 * earlier months, and a stats line underneath (average, highest month, selected month vs average).
 * The selected month's bar is solid; earlier months are lighter.
 */
@Component({
  selector: 'app-trend-chart',
  standalone: false,
  templateUrl: './trend-chart.html',
  styleUrl: '../category-chart/category-chart.scss',
})
export class TrendChart {
  readonly data = input.required<MonthAmount[]>();
  /** v17.0 (§35.5): inside the Trends card — no card surface or title of its own (the tab names it). */
  readonly embedded = input(false);

  protected readonly plugins = [trendExtras];

  private readonly primary = resolveThemeColor('--mat-sys-primary');
  private readonly textColor = resolveThemeColor('--mat-sys-on-surface-variant', '#44474e');
  private readonly strongText = resolveThemeColor('--mat-sys-on-surface', '#1b1b1f');
  private readonly gridColor = resolveThemeColor('--mat-sys-outline-variant', '#c4c6d0');
  private readonly avgColor = resolveThemeColor('--mat-sys-tertiary', '#855300');
  /** Earlier months: translucent primary — a little stronger in dark mode, where primary is pale (R39 AC6). */
  private readonly earlierAlpha = isDarkTheme() ? 0.55 : 0.4;

  /** Drop leading empty months, keeping at least the last MIN_MONTHS. */
  protected readonly months = computed(() => {
    const all = this.data();
    const first = all.findIndex((m) => m.amount > 0);
    const start = first < 0 ? all.length - MIN_MONTHS : Math.min(first, all.length - MIN_MONTHS);
    return all.slice(Math.max(0, start));
  });

  /** Average / highest of the months BEFORE the selected one (the selected month may still be running). */
  protected readonly stats = computed(() => {
    const ms = this.months();
    const current = ms[ms.length - 1];
    const earlier = ms.slice(0, -1);
    if (!current || !earlier.some((m) => m.amount > 0)) return null;
    const average = earlier.reduce((s, m) => s + m.amount, 0) / earlier.length;
    const highest = ms.reduce((a, b) => (b.amount > a.amount ? b : a));
    const vsAvg = average > 0 ? Math.round(((current.amount - average) / average) * 100) : null;
    return {
      average,
      highest: { label: monthLabel.format(monthToDate(highest.month)), amount: highest.amount },
      current: monthLabel.format(monthToDate(current.month)),
      vsAvg,
    };
  });

  protected readonly chartData = computed<ChartConfiguration<'bar'>['data']>(() => {
    const ms = this.months();
    const last = ms.length - 1;
    return {
      labels: ms.map((m) => monthLabel.format(monthToDate(m.month))),
      datasets: [
        {
          label: 'Spent',
          data: ms.map((m) => m.amount),
          backgroundColor: ms.map((_, i) => (i === last ? this.primary : withAlpha(this.primary, this.earlierAlpha))),
          borderRadius: 8,
          maxBarThickness: 36,
        },
      ],
    };
  });

  protected readonly options = computed<ChartConfiguration<'bar'>['options']>(() => {
    // R48: new options when privacy mode flips → ng2-charts redraws the bar labels and ticks (formatInrShort).
    amountsHidden();
    const extras: TrendExtras = {
      average: this.stats()?.average ?? null,
      labelColor: this.strongText,
      lineColor: this.avgColor,
      font: '600 12px Inter, system-ui, sans-serif',
    };
    return {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 22 } }, // room for the amount above the tallest bar
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => monthYear.format(monthToDate(this.months()[items[0].dataIndex].month)),
            label: (ctx) => ` ${formatInr(ctx.parsed.y ?? 0)}`,
          },
        },
        // Read by the trendExtras plugin; not a Chart.js built-in.
        ...({ trendExtras: extras } as object),
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: this.textColor } },
        y: {
          beginAtZero: true,
          grid: { color: this.gridColor },
          border: { display: false },
          ticks: { color: this.textColor, maxTicksLimit: 4, callback: (v) => formatInrShort(Number(v)) },
        },
      },
    };
  });

  protected monthName(month: string): string {
    return monthYear.format(monthToDate(month));
  }
}
