import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { PageMotion } from '../../../core/services/page-motion.service';
import { Label } from '../../../shared/models';
import { tripDates, tripWhen } from '../../../shared/utils/trips';

/** A trip on the Budgets page: days, what is left, bar and status; without a budget only what was spent (v22.0, R114 AC9). */
@Component({
  selector: 'app-trip-card',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trip-card.html',
  styleUrl: './trip-card.scss',
})
export class TripCard {
  readonly label = input.required<Label>();
  protected readonly moving = inject(PageMotion).trip;
  protected readonly trip = computed(() => this.label().trip!);
  protected readonly dates = computed(() => tripDates(this.trip()));
  protected readonly when = computed(() => tripWhen(this.trip()));
  protected readonly percent = computed(() => (this.label().total / this.trip().budget!) * 100);
}
