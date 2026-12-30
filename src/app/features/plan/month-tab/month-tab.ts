import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { PasskeyService } from '../../../core/services/passkey.service';
import { PlanService } from '../../../core/services/plan.service';
import { FormWindow } from '../../../shared/components/form/form-window';
import { SalaryDialog } from '../../../shared/components/salary-dialog/salary-dialog';
import { PlanMonth, SalaryRow } from '../../../shared/models';
import { SlimBarService } from '../../../core/services/slim-bar.service';
import { addMonths, currentMonth, monthLabel } from '../../../shared/utils/date.utils';
import { SalaryPrivacyService } from '../salary-privacy.service';
import { RefreshService } from '../../../core/services/refresh.service';

const monthName = (m: string) => monthLabel(m);

/**
 * Plan → Month (R17 AC1–AC2, AC5; R18 AC3, AC6; R19 AC1–AC3): pick a month and see
 *  - the formula (salary − regular − limits = planned; actual so far),
 *  - every member's salary — anyone may enter / change anyone's (R17 AC2),
 * Future months (up to a year ahead) are a preview. The paid checklist moved to Regular in v16.4 (R69 AC3).
 */
@Component({
  selector: 'app-month-tab',
  standalone: false,
  templateUrl: './month-tab.html',
  styleUrl: './month-tab.scss',
})
export class MonthTab {
  private readonly planService = inject(PlanService);
  private readonly forms = inject(FormWindow);
  private readonly auth = inject(AuthService);
  protected readonly myId = computed(() => this.auth.userMe()?.user.id ?? null);
  /** R22: every salary (mine too) + totals hidden until the PIN is entered (state shared with the Savings tab). */
  protected readonly privacy = inject(SalaryPrivacyService);
  protected readonly hidden = computed(() => !this.privacy.revealed());
  /** v17.2 (R77 AC5): the Show button says "Face ID" only when this device can use my passkey (as the PIN dialog). */
  private readonly passkeys = inject(PasskeyService);
  protected readonly hasPasskey = computed(
    () => this.passkeys.supported() && (this.auth.userMe()?.passkeyCount ?? 0) > 0,
  );

  protected readonly month = signal(currentMonth());
  protected readonly maxMonth = addMonths(currentMonth(), 12);
  protected readonly plan = signal<PlanMonth | null>(null);
  /** v13.3 (UX-PLAN-001): first load of this month failed → error state with Try again. */
  protected readonly loadError = signal(false);
  /** The month `plan` belongs to — so another month's numbers never show under this month's label. */
  private loadedMonth: string | null = null;
  private request?: Subscription;

  private readonly slim = inject(SlimBarService);
  protected readonly isFuture = computed(() => this.month() > currentMonth());
  protected readonly startLabel = computed(() => {
    const start = this.plan()?.planStartMonth;
    return start ? monthName(start) : null;
  });
  /** The signed-in member first, then the others by name (like the Budgets page). */
  protected readonly salaries = computed(() => {
    const rows = this.plan()?.salaries ?? [];
    const me = this.myId();
    return [...rows.filter((r) => r.user.id === me), ...rows.filter((r) => r.user.id !== me)];
  });
  constructor() {
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    // v5: any Add (header button, phone bar, empty state) → refresh (design §13.3).
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    effect(() => this.slim.month.set(monthName(this.month()))); // R120 AC15: beside "Plan" in the slim bar
    inject(DestroyRef).onDestroy(() => this.slim.month.set(''));
    effect(() => {
      this.month();
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.request?.unsubscribe(); // a newer month wins over a slower older request
    const month = this.month();
    if (this.loadedMonth !== month) this.plan.set(null); // new month → placeholder, never last month's figures
    this.loadError.set(false);
    this.request = this.planService.get(month).subscribe({
      next: (p) => {
        this.loadedMonth = month;
        this.plan.set(p);
      },
      // A failed refresh keeps what is shown (the snackbar says why); nothing shown yet → error state.
      error: () => this.loadError.set(!this.plan()),
    });
  }

  protected isMe(row: SalaryRow): boolean {
    return row.user.id === this.myId();
  }

  protected editSalary(row: SalaryRow): void {
    SalaryDialog.open(this.forms, { user: row.user, month: this.month(), amount: row.amount, isMe: this.isMe(row) })
      .pipe(filter(Boolean))
      .subscribe((p) => this.plan.set(p));
  }
}
