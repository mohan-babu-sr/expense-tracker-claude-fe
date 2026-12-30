import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { filter } from 'rxjs';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { MonthAmount, RunningTotals } from '../../../shared/models';
import { currentMonth, monthLabel, monthToDate, todayIso } from '../../../shared/utils/date.utils';
import { amountsHidden } from '../../../shared/utils/privacy';
import { formatInr } from '../chart-utils';
import { CalendarSheet } from '../calendar-sheet/calendar-sheet';

/** The drawing's own size; it is stretched to the card. */
const W = 320;
const H = 104;
const BASE = 100;
const TOP = 94;
/** The tallest bar in px; the letters below it take the rest of the 158. */
const BAR_MAX = 134;

const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });
/** Width of the details (trends-card.scss) and their arrow's smallest distance from the corner. */
const BUBBLE = 236;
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
  host: { '(document:pointerdown)': 'outside($event)', '(document:keydown.escape)': 'details.set(null)' },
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** v24.1 (R120 AC5, AC6; design §79.2): the bar whose details show; `open` = tapped, so they stay and offer the month. */
  protected readonly details = signal<{ index: number; left: number; arrow: number; bottom: number; open: boolean } | null>(null);
  protected readonly bubble = computed(() => {
    const at = this.details();
    const months = this.months();
    const m = at && months[at.index];
    if (!m) return null;
    const first = months.findIndex((x) => x.amount > 0);
    const before = at.index > first && first >= 0 ? months[at.index - 1] : null;
    const average = this.average();
    const today = todayIso();
    return {
      ...at,
      title: monthLabel(m.month),
      amount: m.amount,
      lines: m.amount
        ? [before?.amount && this.compare(m.amount, before.amount, long.format(monthToDate(before.month))), average && this.compare(m.amount, average.amount, 'the average')].filter((l) => !!l)
        : [],
      running: m.month === currentMonth() ? `Not over yet: day ${+today.slice(8)} of ${monthDays(m.month)}` : '',
      go: at.open && m.amount > 0 && m.month !== this.month() ? { month: m.month, name: long.format(monthToDate(m.month)) } : null,
    };
  });

  /** With hidden amounts not even "more" or "less" (AC7). */
  private compare(amount: number, other: number, name: string): string {
    if (amountsHidden()) return '';
    const diff = Math.round(amount) - Math.round(other);
    return diff ? `${formatInr(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${name}` : `The same as ${name}`;
  }

  /** The mouse points, or the keyboard is on the bar. */
  protected show(index: number, bar: EventTarget | null, open = false): void {
    const el = bar as HTMLElement;
    const box = el.parentElement!;
    const middle = el.offsetLeft + el.offsetWidth / 2;
    const left = Math.max(0, Math.min(box.clientWidth - BUBBLE, middle - BUBBLE / 2));
    this.details.set({ index, left, arrow: middle - left, bottom: this.bars()[index].height + 24 + 12, open });
  }

  protected hover(index: number, event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.show(index, event.currentTarget);
  }

  protected focus(index: number, event: FocusEvent): void {
    if ((event.target as HTMLElement).matches(':focus-visible')) this.show(index, event.currentTarget);
  }

  /** A mouse or Enter opens the month; a finger sees the details first. */
  protected press(index: number, event: MouseEvent): void {
    const type = (event as PointerEvent).pointerType;
    if (type === 'touch' || type === 'pen') return this.show(index, event.currentTarget, true);
    this.go(this.months()[index].month);
  }

  protected leave(): void {
    if (!this.details()?.open) this.details.set(null);
  }

  protected blur(event: FocusEvent): void {
    if (!(event.relatedTarget as HTMLElement | null)?.closest('.details')) this.details.set(null);
  }

  protected go(month: string): void {
    this.details.set(null);
    this.pickMonth.emit(month);
  }

  protected outside(event: Event): void {
    if (this.details()?.open && !(this.host.nativeElement.contains(event.target as Node) && (event.target as HTMLElement).closest('.bars'))) this.details.set(null);
  }

  private readonly max = computed(() => Math.max(...this.months().map((m) => m.amount), 0));
  protected readonly bars = computed(() =>
    this.months().map(({ month, amount }, i, all) => ({
      month,
      letter: long.format(monthToDate(month))[0],
      label: [monthLabel(month), amount ? formatInr(amount) : 'No expenses', amount && all[i - 1]?.amount ? this.compare(amount, all[i - 1].amount, long.format(monthToDate(all[i - 1].month))) : ''].filter(Boolean).join(', '),
      height: this.max() ? (amount / this.max()) * BAR_MAX : 0,
      on: month === this.month(),
    })),
  );
  /** The average since the group's first month with an expense; nothing to compare with only one. */
  protected readonly average = computed(() => {
    const first = this.months().findIndex((m) => m.amount > 0);
    const used = first < 0 ? [] : this.months().slice(first);
    if (used.length < 2) return null;
    const amount = used.reduce((sum, m) => sum + m.amount, 0) / used.length;
    return { amount, bottom: (amount / this.max()) * BAR_MAX };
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
