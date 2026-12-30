import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { closedMonthName } from '../../../shared/utils/closed-month';
import { addMonths, currentMonth } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';

/**
 * "From December on" or "Only December", and what that does to the earlier months, this one and the later ones (v19.6, R104 AC1,
 * design §63.1; its look comes from the form around it). A finished month has no choice: only that one changes.
 */
@Component({
  selector: 'app-limit-months',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './limit-months.html',
})
export class LimitMonths {
  /** `YYYY-MM`. */
  readonly month = input.required<string>();
  readonly only = model.required<boolean>();
  /** The amount typed; 0 = nothing (valid) yet. */
  readonly amount = input.required<number>();
  /** What the later months have now; undefined = not known here. */
  readonly normal = input<number | null>();
  /** Said of a month without an amount: "no limit". */
  readonly nothing = input.required<string>();

  protected readonly name = computed(() => closedMonthName(this.month(), currentMonth()));
  protected readonly finished = computed(() => this.month() < currentMonth());
  protected readonly effect = computed(() => {
    const only = this.only();
    const amount = this.amount() ? inrExact(this.amount()) : '–';
    const normal = this.normal();
    const later = !only ? amount : normal === undefined ? 'stays as it is' : normal === null ? this.nothing() : inrExact(normal);
    const next = closedMonthName(addMonths(this.month(), 1), currentMonth());
    return [
      { month: `${closedMonthName(addMonths(this.month(), -1), currentMonth())} and earlier`, value: 'stay as they are', same: true },
      { month: this.name(), value: amount, same: false },
      { month: only ? next : `${next} and later`, value: later, same: only && normal === undefined },
    ];
  });
}
