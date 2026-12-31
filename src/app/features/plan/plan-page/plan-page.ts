import { Component, Type, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { SalaryPrivacyService } from '../../../shared/privacy/salary-privacy.service';

export type PlanTab = 'month' | 'regular' | 'savings' | 'notes';
const TABS: readonly PlanTab[] = ['month', 'regular', 'savings', 'notes'];

/**
 * Plan page (R17–R19, design §12.5): four views behind a segmented switch —
 *   Month    salaries and the formula for one month
 *   Regular  this month's paid checklist (v16.4, R69 AC3) + the regular item templates
 *   Savings  overall savings, history and withdrawals
 *   Notes    a shared + a private notepad per month (R44, v13)
 * The view lives in the URL (`/plan?tab=savings`), so the dashboard can link straight to it and Back works.
 * A button toggle instead of mat-tab-group: same look as Upcoming's Open/Done, and no extra Material module.
 */
@Component({
  selector: 'app-plan-page',
  standalone: false,
  templateUrl: './plan-page.html',
  styleUrl: './plan-page.scss',
  // R22 AC3: one privacy state per visit to Plan, shared by its tabs (see the service).
  providers: [SalaryPrivacyService],
})
export class PlanPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly tab = toSignal(
    this.route.queryParamMap.pipe(
      map((q) => {
        const t = q.get('tab') as PlanTab | null;
        return t && TABS.includes(t) ? t : 'month';
      }),
    ),
    { initialValue: 'month' as PlanTab },
  );

  /** R120 AC16: the side its content comes in from. */
  protected readonly place = computed(() => TABS.indexOf(this.tab()));

  protected readonly subtitle = computed(() => {
    switch (this.tab()) {
      case 'regular':
        return 'Must-pay items set aside first each month';
      case 'savings':
        return 'What the group has saved so far';
      case 'notes':
        return 'A notepad for each month';
      default:
        return 'Salary − regular − limits = savings';
    }
  });

  /** v13.5 (design §24.3): the Notes view's module, imported the first time Notes is shown. */
  protected readonly notes = signal<{ component: Type<unknown>; module: Type<unknown> } | null>(null);

  protected readonly notesError = signal(false);

  constructor() {
    effect(() => {
      if (this.tab() === 'notes') untracked(() => this.loadNotes());
    });
  }

  protected loadNotes(): void {
    if (this.notes()) return;
    this.notesError.set(false);
    import('../notes-module').then(
      ({ NotesModule }) => this.notes.set({ component: NotesModule.entry, module: NotesModule }),
      () => this.notesError.set(true),
    );
  }

  protected select(tab: PlanTab): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'month' ? null : tab },
      replaceUrl: true,
    });
  }
}
