import { Component, computed, inject, input, output, signal } from '@angular/core';
import { filter } from 'rxjs';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { MonthAmount, RunningTotals } from '../../../shared/models';
import { currentMonth, monthLabel, monthToDate, todayIso } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { amountsHidden } from '../../../shared/utils/privacy';
import { MonthBar } from '../../../shared/month-bars/month-bars';
import { formatInr } from '../chart-utils';
import { CalendarSheet } from '../calendar-sheet/calendar-sheet';

/** The drawing's own size; it is stretched to the card. */
const W = 320;
const H = 104;
const BASE = 100;
const TOP = 94;

const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const short = new Intl.DateTimeFormat('en-IN', { month: 'short' });

const monthDays = (month: string) => new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();

/**
 * "Trend" (R118 AC6, v23.3; R50, R7 AC3): twelve months as bars, each of which moves Home to that month, then the running total
 * against the month before. Drawn as HTML and SVG (no chart library); every number is also text.
 */
@Component({
  selector: 'app-trends-card',
  standalone: false,
  templateUrl: './trends-card.html',
  styleUrl: './trends-card.scss',
})
export class TrendsCard {
  /** null = no running totals for this month (yet). */
  readonly running = input<RunningTotals | null>(null);
  readonly months = input.required<MonthAmount[]>();
  readonly byDay = input.required<{ date: string; amount: number }[]>();
  readonly month = input.required<string>();
  readonly pickMonth = output<string>();
  readonly openDay = output<string>();
  private readonly popups = inject(ResponsiveDialogService);

  /** With hidden amounts not even "more" or "less" (AC7). */
  private compare(amount: number, other: number, name: string): string {
    if (amountsHidden()) return '';
    const diff = Math.round(amount) - Math.round(other);
    return diff ? `${formatInr(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${name}` : `The same as ${name}`;
  }

  /** Twelve bars with their details (v24.1, R120 AC5; design §79.2). */
  protected readonly bars = computed<MonthBar[]>(() => {
    const months = this.months();
    const first = months.findIndex((m) => m.amount > 0);
    const average = this.average();
    const today = todayIso();
    return months.map(({ month, amount }, i) => {
      const before = i > first && first >= 0 && months[i - 1].amount ? months[i - 1] : null;
      const change = amount && before ? this.compare(amount, before.amount, long.format(monthToDate(before.month))) : '';
      const lines = [
        change,
        amount && average ? this.compare(amount, average, 'the average') : '',
        month === currentMonth() ? `Not over yet: day ${+today.slice(8)} of ${monthDays(month)}` : '',
      ];
      const title = monthLabel(month);
      return {
        month,
        value: amount,
        on: month === this.month(),
        label: [title, amount ? formatInr(amount) : 'No expenses', change].filter(Boolean).join(', '),
        title,
        amount: amount ? inrExact(amount) : 'No expenses',
        lines: lines.filter(Boolean),
        opens: amount > 0 && month !== this.month(),
      };
    });
  });
  /** The average since the group's first month with an expense; nothing to compare with only one. */
  protected readonly average = computed(() => {
    const first = this.months().findIndex((m) => m.amount > 0);
    const used = first < 0 ? [] : this.months().slice(first);
    if (used.length < 2) return null;
    return used.reduce((sum, m) => sum + m.amount, 0) / used.length;
  });

  /** The day pointed at (0 = the 1st); null = the last one. */
  private readonly day = signal<number | null>(null);

  protected readonly line = computed(() => {
    const r = this.running();
    const last = r?.current.at(-1);
    if (!r || !last) return null;
    const days = Math.max(r.days, r.previous?.length ?? 0);
    const top = Math.max(last, r.previous?.at(-1) ?? 0);
    const x = (i: number) => ((i + 1) / days) * W;
    const y = (v: number) => BASE - (v / top) * TOP;
    const path = (values: number[]) => `M0 ${BASE}` + values.map((v, i) => `L${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const end = r.current.length - 1;
    const at = Math.min(this.day() ?? end, end);
    const current = path(r.current);
    return {
      days,
      end,
      current,
      area: `${current}L${x(end).toFixed(1)} ${BASE}Z`,
      previous: r.previous ? path(r.previous) : '',
      dot: { x: (x(at) / W) * 100, y: (y(r.current[at]) / H) * 100, pointed: this.day() !== null },
      name: long.format(monthToDate(this.month())),
      previousName: long.format(monthToDate(r.previousMonth)),
      say: this.say(r, at),
      total: last,
      previousTotal: r.previous?.at(-1) ?? null,
    };
  });

  /** "₹28,961 by 29 Dec" and "₹10,637 more than by 29 Nov". The same day of a shorter month is its last one. */
  private say(r: RunningTotals, at: number): { amount: number; when: string; diff: number; word: string } {
    const amount = r.current[at];
    const when = `by ${at + 1} ${short.format(monthToDate(this.month()))}`;
    if (!r.previous) return { amount, when, diff: 0, word: `No expenses in ${long.format(monthToDate(r.previousMonth))} to compare with` };
    const day = Math.min(at + 1, r.previous.length);
    const before = `by ${day} ${short.format(monthToDate(r.previousMonth))}`;
    const diff = Math.round((amount - r.previous[day - 1]) * 100) / 100;
    return { amount, when, diff: Math.abs(diff), word: diff ? `${diff > 0 ? 'more' : 'less'} than ${before}` : `The same as ${before}` };
  }

  protected point(event: PointerEvent, days: number, end: number): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const day = Math.ceil(((event.clientX - box.left) / box.width) * days) - 1;
    this.day.set(Math.max(0, Math.min(end, day)));
  }

  protected unpoint(): void {
    this.day.set(null);
  }

  protected calendar(): void {
    CalendarSheet.open(this.popups, { month: this.month(), byDay: this.byDay() })
      .pipe(filter(Boolean))
      .subscribe((day) => this.openDay.emit(day));
  }
}
