import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { monthToDate } from '../utils/date.utils';

const LETTER = 24;
/** Width of the details (month-bars.scss). */
const BUBBLE = 236;

const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });

export interface MonthBar {
  /** `YYYY-MM` */
  month: string;
  /** Below 0: under the line, in red. */
  value: number;
  /** A short line at this value: the same month of the year before. */
  mark?: number | null;
  /** The month shown on Home. */
  on?: boolean;
  /** Not there yet: only its letter. */
  off?: boolean;
  /** What a screen reader says. */
  label: string;
  /** The details above the bar, ready to read. */
  title: string;
  amount: string;
  lines: string[];
  /** The details offer "Open October". */
  opens: boolean;
}

/**
 * Twelve months as bars that tell their month (R120 AC5–AC7, design §79.2; shared since v25.0, §80.3): pointing or the keyboard shows the
 * details, a mouse click or Enter opens the month; a finger sees the details first, with a button. All words come from the page.
 */
@Component({
  selector: 'app-month-bars',
  standalone: false,
  templateUrl: './month-bars.html',
  styleUrl: './month-bars.scss',
  host: { '(document:pointerdown)': 'outside($event)', '(document:keydown.escape)': 'details.set(null)' },
})
export class MonthBars {
  readonly months = input.required<MonthBar[]>();
  readonly label = input.required<string>();
  /** A dashed line at this value. */
  readonly average = input<number | null>(null);
  /** Of the tallest bar, in px; the letters come below. */
  readonly height = input(134);
  readonly pick = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The bar whose details show; `open` = tapped, so they stay and offer the month. */
  protected readonly details = signal<{ index: number; left: number; arrow: number; bottom: number; open: boolean } | null>(null);
  protected readonly bubble = computed(() => {
    const at = this.details();
    const m = at && this.months()[at.index];
    return m && !m.off ? { ...at, ...m, go: at.open && m.opens ? long.format(monthToDate(m.month)) : '' } : null;
  });

  /** Rupees → px; `zero` = where the bars stand. */
  private readonly scale = computed(() => {
    const all = this.months().flatMap((m) => [m.value, m.mark ?? 0]);
    const low = Math.min(0, ...all);
    const range = Math.max(0, ...all) - low;
    const px = range ? this.height() / range : 0;
    return { px, zero: -low * px };
  });
  protected readonly bars = computed(() => {
    const { px, zero } = this.scale();
    return this.months().map((m) => ({
      ...m,
      letter: long.format(monthToDate(m.month))[0],
      below: m.value < 0,
      height: Math.abs(m.value) * px,
      foot: m.value < 0 ? zero + m.value * px : zero,
      line: m.mark === null || m.mark === undefined ? null : zero + m.mark * px,
    }));
  });
  protected readonly dashed = computed(() => {
    const average = this.average();
    return average === null ? null : this.scale().zero + average * this.scale().px + LETTER;
  });
  /** Only drawn when a month is below it. */
  protected readonly zeroLine = computed(() => (this.scale().zero ? this.scale().zero + LETTER : null));

  /** The mouse points, or the keyboard is on the bar. */
  private show(index: number, bar: EventTarget | null, open = false): void {
    const el = bar as HTMLElement;
    const box = el.parentElement!;
    const middle = el.offsetLeft + el.offsetWidth / 2;
    const left = Math.max(0, Math.min(box.clientWidth - BUBBLE, middle - BUBBLE / 2));
    const b = this.bars()[index];
    const top = Math.max(b.foot + b.height, b.line ?? 0);
    this.details.set({ index, left, arrow: middle - left, bottom: top + LETTER + 12, open });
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
    this.pick.emit(month);
  }

  protected outside(event: Event): void {
    if (this.details()?.open && !(this.host.nativeElement.contains(event.target as Node) && (event.target as HTMLElement).closest('.bars'))) this.details.set(null);
  }
}
