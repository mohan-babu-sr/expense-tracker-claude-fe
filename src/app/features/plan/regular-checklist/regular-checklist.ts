import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { PlanService } from '../../../core/services/plan.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { everyLabel } from '../../../shared/constants';
import { PlanMonth, RegularEntry } from '../../../shared/models';
import { addMonths, currentMonth, daysUntil, monthLabel } from '../../../shared/utils/date.utils';
import { celebrateOnce, haptic } from '../../../shared/utils/motion';
import { RegularEntryDialog, RegularEntryDialogData } from '../regular-entry-dialog/regular-entry-dialog';

/**
 * Plan → Regular → "This month" (R18 AC3, R38 AC3; moved here from the Month view in v16.4, R69 AC3, design §31.11):
 * the month's regular entries with the Paid tick, "Change for this month" and the confetti when the last one is ticked.
 * Its own month picker; future months are a preview from the templates (nothing to tick yet).
 * The Regular view calls `load()` after an item is added, changed or deleted.
 */
@Component({
  selector: 'app-regular-checklist',
  standalone: false,
  templateUrl: './regular-checklist.html',
  styleUrl: './regular-checklist.scss',
})
export class RegularChecklist {
  private readonly planService = inject(PlanService);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);

  protected readonly celebrate = signal(false);
  protected readonly month = signal(currentMonth());
  protected readonly maxMonth = addMonths(currentMonth(), 12);
  protected readonly plan = signal<PlanMonth | null>(null);
  protected readonly loadError = signal(false);
  protected readonly busyEntry = signal<string | null>(null);
  private loadedMonth: string | null = null;
  private request?: Subscription;

  protected readonly isFuture = computed(() => this.month() > currentMonth());
  protected readonly title = computed(() => (this.month() === currentMonth() ? 'This month' : monthLabel(this.month())));
  protected readonly paidCount = computed(() => (this.plan()?.regular ?? []).filter((e) => e.paidAt).length);
  /** For the progress ring (v5.1): share of this month's regular items ticked paid. */
  protected readonly paidPct = computed(() => {
    const n = this.plan()?.regular.length ?? 0;
    return n ? Math.round((this.paidCount() / n) * 100) : 0;
  });
  protected readonly everyLabel = everyLabel;
  /** v18.5 (R92 AC6): the next one due first, then those without a day, paid ones last. */
  protected readonly rows = computed(() =>
    [...(this.plan()?.regular ?? [])].sort(
      (a, b) =>
        Number(!!a.paidAt) - Number(!!b.paidAt) ||
        (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
        a.name.localeCompare(b.name),
    ),
  );

  constructor() {
    // R92 AC4: a reminder opens the month of its payment (the 1st's rent is announced in the month before).
    // v20.4 (R112 AC3): then the month leaves the address, so the same link works again after the arrows were used.
    const route = inject(ActivatedRoute);
    const router = inject(Router);
    route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((q) => {
      const month = q.get('month');
      if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > this.maxMonth) return;
      this.month.set(month);
      void router.navigate([], { relativeTo: route, queryParams: { month: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    inject(ExpenseEventsService)
      .added$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    effect(() => {
      this.month();
      untracked(() => this.load());
    });
  }

  load(): void {
    this.request?.unsubscribe(); // a newer month wins over a slower older request
    const month = this.month();
    if (this.loadedMonth !== month) this.plan.set(null);
    this.loadError.set(false);
    this.request = this.planService.get(month).subscribe({
      next: (p) => {
        this.loadedMonth = month;
        this.plan.set(p);
      },
      error: () => this.loadError.set(!this.plan()),
    });
  }

  /** "in 3 days" / "Overdue by 2 days"; null in a past month, where the days no longer help. */
  protected due(date: string): { text: string; soon: boolean; late: boolean } | null {
    if (this.month() < currentMonth()) return null;
    const days = daysUntil(date);
    if (days < 0) return { text: `Overdue by ${-days} ${days === -1 ? 'day' : 'days'}`, soon: false, late: true };
    return { text: days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`, soon: days <= 3, late: false };
  }

  /** Paid ⇄ not paid; the server's answer carries the "who / when" text. */
  protected togglePaid(entry: RegularEntry): void {
    if (!entry.id || this.busyEntry()) return;
    this.busyEntry.set(entry.id);
    this.planService.updateEntry(entry.id, { paid: !entry.paidAt }).subscribe({
      next: (updated) => {
        this.replaceEntry(updated);
        this.busyEntry.set(null);
        haptic();
        // R38 AC3: the tick that completes the month's checklist → confetti, once per month on this device.
        const list = this.plan()?.regular ?? [];
        const group = this.auth.userMe()?.user.groupId;
        if (updated.paidAt && list.length && list.every((e) => e.paidAt) && celebrateOnce(`regular:${group}:${this.month()}`)) {
          this.celebrate.set(true);
        }
      },
      error: () => this.busyEntry.set(null), // snackbar from the error interceptor
    });
  }

  /** This month's amount only (R18 AC3) → totals change, so reload the month. */
  protected editAmount(entry: RegularEntry): void {
    this.dialog
      .open<RegularEntryDialog, RegularEntryDialogData, RegularEntry>(RegularEntryDialog, {
        data: { entry, monthLabel: monthLabel(this.month()) },
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'input',
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.load());
  }

  private replaceEntry(updated: RegularEntry): void {
    const p = this.plan();
    if (!p) return;
    this.plan.set({ ...p, regular: p.regular.map((e) => (e.id === updated.id ? updated : e)) });
  }
}
