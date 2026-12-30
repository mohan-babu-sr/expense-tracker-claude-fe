import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { currentMonth } from '../../utils/date.utils';

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A month of any year (v24.0, design §78.2): the year with arrows, twelve buttons, and "No month" where none is an answer. */
@Component({
  selector: 'app-month-tiles',
  standalone: false,
  templateUrl: './month-tiles.html',
  styleUrl: './month-tiles.scss',
})
export class MonthTiles {
  /** `YYYY-MM`. */
  readonly value = input<string | null>(null);
  readonly min = input('2000-01');
  readonly max = input('2100-12');
  /** The button for "none": "No month". */
  readonly none = input('');
  readonly picked = output<string | null>();

  protected readonly year = linkedSignal(() => Number((this.value() || (this.min() > currentMonth() ? this.min() : currentMonth())).slice(0, 4)));
  protected readonly canBack = computed(() => this.year() > Number(this.min().slice(0, 4)));
  protected readonly canNext = computed(() => this.year() < Number(this.max().slice(0, 4)));
  protected readonly months = computed(() =>
    NAMES.map((label, i) => {
      const id = `${this.year()}-${String(i + 1).padStart(2, '0')}`;
      // The chosen one can always be tapped again, also when it lies outside (a goal's month that has passed).
      return { id, label, name: `${label} ${this.year()}`, off: (id < this.min() || id > this.max()) && id !== this.value() };
    }),
  );
}
