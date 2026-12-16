import { Component, computed, input, output } from '@angular/core';
import { inrExact } from '../../../shared/utils/money';
import { todayIso } from '../../../shared/utils/date.utils';
import { maskedMoney } from '../../../shared/utils/privacy';

/** 0 = no spending; 1–5 = shade (5 = the month's biggest days). */
type Level = 0 | 1 | 2 | 3 | 4 | 5;

export interface CalendarDay {
  date: string;
  day: number;
  amount: number;
  level: Level;
  future: boolean;
  today: boolean;
  /** Compact amount for the laptop cell ("₹1.2K"); '' when nothing was spent. */
  short: string;
  /** Screen readers + tooltip: "Thu 3 Dec: ₹1,200" (NFR5 — never the shade alone). */
  label: string;
}

const compact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const dayLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Daily spending calendar for the dashboard month (R36 AC4, design §19.5): Monday-first month grid, each day shaded
 * by how much was spent. Shades are QUANTILES of the days with spending (not a linear scale), so one huge rent day
 * doesn't leave every other day looking empty. Tap a day → Expenses for that day.
 */
@Component({
  selector: 'app-spend-calendar',
  standalone: false,
  templateUrl: './spend-calendar.html',
  styleUrl: './spend-calendar.scss',
})
export class SpendCalendar {
  /** `YYYY-MM` */
  readonly month = input.required<string>();
  readonly byDay = input.required<{ date: string; amount: number }[]>();
  readonly openDay = output<string>();
  /** v17.0 (§35.5): inside the Trends card — no card surface or title of its own (the tab names it). */
  readonly embedded = input(false);

  protected readonly weekdays = [
    ['M', 'Monday'],
    ['T', 'Tuesday'],
    ['W', 'Wednesday'],
    ['T', 'Thursday'],
    ['F', 'Friday'],
    ['S', 'Saturday'],
    ['S', 'Sunday'],
  ];
  protected readonly levels = [1, 2, 3, 4, 5];

  /** Empty cells before the 1st so it lands under its weekday (Monday = column 1). */
  protected readonly leading = computed(() => {
    const [y, m] = this.month().split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sunday
    return Array.from({ length: (dow + 6) % 7 });
  });

  protected readonly days = computed<CalendarDay[]>(() => {
    const [y, m] = this.month().split('-').map(Number);
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const amounts = new Map(this.byDay().map((d) => [d.date, d.amount]));
    // Quantile level: where the amount ranks among the month's spending days (ties share the higher rank).
    const sorted = [...amounts.values()].filter((a) => a > 0).sort((a, b) => a - b);
    const level = (amount: number): Level => {
      if (amount <= 0 || !sorted.length) return 0;
      const rank = sorted.lastIndexOf(amount) + 1;
      return Math.max(1, Math.ceil((rank / sorted.length) * 5)) as Level;
    };
    const today = todayIso();
    return Array.from({ length: count }, (_, i) => {
      const date = `${this.month()}-${String(i + 1).padStart(2, '0')}`;
      const amount = amounts.get(date) ?? 0;
      const name = dayLabel.format(new Date(`${date}T00:00:00Z`)).replace(',', '');
      return {
        date,
        day: i + 1,
        amount,
        level: level(amount),
        future: date > today,
        today: date === today,
        short: amount > 0 ? maskedMoney(() => compact.format(amount), '') : '', // R48: no amount in privacy mode
        label: `${name}: ${amount > 0 ? inrExact(amount) : 'no spending'}`,
      };
    });
  });

  /** "Busiest: Thu 3 Dec · ₹4,500" — the one number worth reading at a glance. */
  protected readonly busiest = computed(() => {
    const top = this.days().reduce<CalendarDay | null>((best, d) => (d.amount > (best?.amount ?? 0) ? d : best), null);
    return top ? top.label.replace(':', ' ·') : null;
  });
}
