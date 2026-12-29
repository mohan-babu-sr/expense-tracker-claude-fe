import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { merge } from 'rxjs';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LabelService } from '../../../core/services/label.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { LabelFormService } from '../../../shared/components/label-form/label-form.service';
import { currentMonth } from '../../../shared/utils/date.utils';
import { tripPhase } from '../../../shared/utils/trips';

/**
 * Budgets › Trips and events (v22.0, R114 AC9): the trips that touch the chosen month, in the current month also the coming ones; the
 * other finished ones on demand. Every member may make one.
 */
@Component({
  selector: 'app-trips-section',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trips-section.html',
  styleUrl: './trips-section.scss',
})
export class TripsSection {
  readonly month = input.required<string>();

  private readonly service = inject(LabelService);
  private readonly forms = inject(LabelFormService);
  protected readonly open = signal(false);
  protected readonly failed = signal(false);

  /** Running first, then coming (soonest first), then finished (latest first). */
  private readonly trips = computed(() => {
    const rank = { during: 0, before: 1, after: 2 };
    return this.service
      .labels()
      .flatMap((l) => (l.trip ? [{ l, trip: l.trip, phase: tripPhase(l.trip) }] : []))
      .sort((a, b) => rank[a.phase] - rank[b.phase] || (a.phase === 'after' ? b.trip.to.localeCompare(a.trip.to) : a.trip.from.localeCompare(b.trip.from)));
  });
  private readonly here = computed(() => {
    const month = this.month();
    return new Set(
      this.trips()
        .filter(({ trip, phase }) => (trip.from.slice(0, 7) <= month && trip.to.slice(0, 7) >= month) || (phase === 'before' && month === currentMonth()))
        .map(({ l }) => l.id),
    );
  });
  protected readonly shown = computed(() => this.trips().filter(({ l }) => this.here().has(l.id)).map(({ l }) => l));
  protected readonly finished = computed(() => this.trips().filter(({ l, phase }) => phase === 'after' && !this.here().has(l.id)).map(({ l }) => l));

  constructor() {
    this.load();
    const events = inject(ExpenseEventsService);
    merge(events.added$, events.changed$, inject(RefreshService).refresh$)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  protected load(): void {
    this.failed.set(false);
    this.service.refresh().subscribe({ error: () => this.failed.set(!this.service.loaded()) });
  }

  protected add(): void {
    this.forms.open({ trip: true }).subscribe();
  }
}
