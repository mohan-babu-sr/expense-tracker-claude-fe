import { Component, ViewEncapsulation, booleanAttribute, computed, input, linkedSignal, output, signal } from '@angular/core';
import { EARLIEST_DATE, addDaysIso, fromIsoDate, toIsoDate, todayIso } from '../../utils/date.utils';
import { ChoiceTile } from '../choice-tiles/choice-tiles';

const dayText = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const shortDay = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
/** "Tue 29 Dec" (no comma, as everywhere in the lists). */
const day = (iso: string) => dayText.format(fromIsoDate(iso)).replace(',', '');

/**
 * The day of an expense (v23.0, R115 AC4, AC7, design §74.4). Never a future day, unless `anyDay`.
 * - `sheet` (phone): Today · Yesterday · Pick a date as tiles; the last one shows the calendar with Back and "Use 27 Dec";
 * - in a row (tablet, laptop): Today and Yesterday beside the calendar; a day chooses at once.
 * No style encapsulation: the calendar's cells are Material's own elements. Every class here starts with `date-panel`.
 */
@Component({
  selector: 'app-date-panel',
  standalone: false,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './date-panel.html',
  styleUrl: './date-panel.scss',
  host: { class: 'date-panel' },
})
export class DatePanel {
  readonly value = input<string | null>(null);
  readonly sheet = input(false, { transform: booleanAttribute });
  /** Days to come too, and no Today / Yesterday (a due date, the days of a trip). */
  readonly anyDay = input(false, { transform: booleanAttribute });
  /** First day that can be chosen. */
  readonly from = input<string | null>(null);
  readonly picked = output<string>();

  protected readonly today = todayIso();
  protected readonly yesterday = addDaysIso(this.today, -1);
  protected readonly minDate = computed(() => fromIsoDate(this.from() ?? EARLIEST_DATE));
  protected readonly maxDate = computed(() => (this.anyDay() ? null : fromIsoDate(this.today)));
  protected readonly startAt = computed(() => this.chosen() ?? fromIsoDate(this.from() && this.from()! > this.today ? this.from()! : this.today));
  protected readonly calendar = signal(false);
  protected readonly chosen = linkedSignal<Date | null>(() => (this.value() ? fromIsoDate(this.value()!) : null));
  protected readonly useLabel = computed(() => (this.chosen() ? `Use ${this.anyDay() ? day(toIsoDate(this.chosen()!)) : shortDay.format(this.chosen()!)}` : 'Use'));

  /** Which tile is the chosen one: another day belongs to "Pick a date". */
  protected readonly tileId = computed(() => {
    const v = this.value();
    return !v ? null : v === this.today || v === this.yesterday ? v : 'pick';
  });
  protected readonly tiles = computed<ChoiceTile[]>(() => [
    { id: this.today, label: 'Today', icon: 'today', sub: day(this.today) },
    { id: this.yesterday, label: 'Yesterday', icon: 'history', sub: day(this.yesterday) },
    { id: 'pick', label: 'Pick a date', icon: 'calendar_month', sub: this.tileId() === 'pick' ? day(this.value()!) : undefined },
  ]);

  protected tile(id: string): void {
    if (id === 'pick') this.calendar.set(true);
    else this.picked.emit(id);
  }

  protected use(d: Date | null): void {
    if (d) this.picked.emit(toIsoDate(d));
  }
}
