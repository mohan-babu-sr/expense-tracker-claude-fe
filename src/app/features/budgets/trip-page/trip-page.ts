import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, map, merge } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LabelService } from '../../../core/services/label.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { AddExpenseFlow } from '../../../shared/components/expense-form-dialog/add-expense-flow.service';
import { STATUS_TEXT } from '../../../shared/components/budget-progress/budget-progress';
import { LabelFormService } from '../../../shared/components/label-form/label-form.service';
import { LabelSummary } from '../../../shared/models';
import { daysUntil, todayIso } from '../../../shared/utils/date.utils';
import { tripDates, tripPhase, tripWhen } from '../../../shared/utils/trips';

/**
 * One trip or event (v22.0, R114 AC10): what is left of its budget and about how much a day, by category, who paid, the way to its
 * expenses. Before: when it starts. After: "Finished" and the total. Gone → back to Budgets with a message.
 */
@Component({
  selector: 'app-trip-page',
  standalone: false,
  templateUrl: './trip-page.html',
  styleUrl: './trip-page.scss',
})
export class TripPage {
  private readonly labels = inject(LabelService);
  private readonly forms = inject(LabelFormService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly cameFromApp = !!this.router.currentNavigation()?.previousNavigation;

  protected readonly phone = inject(LayoutService).isPhone;
  private readonly me = inject(AuthService).userMe;
  protected readonly myId = computed(() => this.me()?.user.id ?? null);
  /** A warning tapped while another trip is open keeps this page and only changes the id. */
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('id')!)), { requireSync: true });

  protected readonly trip = signal<LabelSummary | null>(null);
  /** False while only what the list knew is shown: the top card, not yet the parts (v24.1, R120 AC18). */
  protected readonly complete = signal(false);
  protected readonly loadError = signal(false);
  private request?: Subscription;

  protected readonly when = computed(() => {
    const t = this.trip()?.trip;
    return t ? `${tripDates(t)} · ${tripWhen(t)}` : '';
  });
  protected readonly budget = computed(() => this.trip()?.trip?.budget ?? null);
  protected readonly percent = computed(() => ((this.trip()?.total ?? 0) / (this.budget() ?? 1)) * 100);
  protected readonly status = computed(() => STATUS_TEXT[this.trip()?.trip?.status ?? 'ok']);
  protected readonly count = computed(() => {
    const n = this.trip()?.expenseCount ?? 0;
    return `${n} ${n === 1 ? 'expense' : 'expenses'}`;
  });

  protected readonly hero = computed<Hero>(() => {
    const { total, trip } = this.trip()!;
    const { budget } = trip!;
    const phase = tripPhase(trip!);
    if (budget === null) return { title: phase === 'after' ? 'Finished · spent in total' : 'Spent', amount: total };
    const left = Math.round((budget - total) * 100) / 100;
    if (phase === 'after') {
      const rest = left ? { amount: Math.abs(left), word: left < 0 ? 'over' : 'left' } : undefined;
      return { title: 'Finished · spent in total', amount: total, rest };
    }
    if (left < 0) return { title: 'Over the budget by', amount: -left };
    const daysLeft = daysUntil(trip!.to, todayIso()) + 1;
    return { title: 'Left for this trip', amount: left, aDay: phase === 'during' && left > 0 ? Math.floor(left / daysLeft) : 0 };
  });

  constructor() {
    // R116 AC1: an expense added here belongs to this trip (header button, rail and the phone's ＋ all use this flow).
    const addFlow = inject(AddExpenseFlow);
    inject(DestroyRef).onDestroy(() => (addFlow.pageLabelIds = []));
    effect(() => {
      addFlow.pageLabelIds = [this.id()];
      untracked(() => {
        const known = this.labels.of([this.id()])[0];
        this.complete.set(false);
        this.trip.set(known?.trip ? { ...known, byCategory: [], byPerson: [] } : null);
        this.load();
      });
    });
    const events = inject(ExpenseEventsService);
    merge(events.added$, events.changed$, inject(RefreshService).refresh$)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  protected load(): void {
    this.request?.unsubscribe();
    this.loadError.set(false);
    this.request = this.labels.summary(this.id(), skipErrorSnackbar()).subscribe({
      next: (s) => {
        if (!s.trip) return this.gone();
        this.trip.set(s);
        this.complete.set(true);
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 404 || err.status === 400) return this.gone(); // deleted, or no such id
        if (!this.complete()) this.trip.set(null);
        this.loadError.set(!this.trip());
        this.notification.error(errorMessage(err));
      },
    });
  }

  private gone(): void {
    this.notification.error('This trip isn’t there any more');
    void this.router.navigate(['/budgets'], { replaceUrl: true });
  }

  protected share(amount: number): number {
    return Math.round((amount / this.trip()!.total) * 100);
  }

  protected edit(): void {
    this.forms.open({ trip: true, label: this.trip()! }).subscribe(() => this.load());
  }

  protected readonly goBack = () => this.back();

  protected back(): void {
    if (this.cameFromApp) this.location.back();
    else void this.router.navigate(['/budgets'], { replaceUrl: true });
  }
}

interface Hero {
  title: string;
  amount: number;
  aDay?: number;
  rest?: { amount: number; word: string };
}
