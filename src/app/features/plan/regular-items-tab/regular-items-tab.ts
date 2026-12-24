import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { filter, switchMap } from 'rxjs';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { everyLabel, REMIND_OPTIONS } from '../../../shared/constants';
import { RegularItem } from '../../../shared/models';
import { monthLabel, ordinal } from '../../../shared/utils/date.utils';
import { RegularItemDialog } from '../regular-item-dialog/regular-item-dialog';
import { RegularChecklist } from '../regular-checklist/regular-checklist';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RefreshService } from '../../../core/services/refresh.service';

const monthShort = (m: string) => monthLabel(m, 'short');

/**
 * Plan → Regular (R18 AC1–AC2, AC5): the templates — rent, maintenance, LIC, subscriptions…
 * Every member may add / edit / delete (R18 AC5). Monthly total = what an every-month item costs per month,
 * so the group sees the usual monthly commitment at a glance (non-monthly items listed separately).
 */
@Component({
  selector: 'app-regular-items-tab',
  standalone: false,
  templateUrl: './regular-items-tab.html',
  styleUrl: './regular-items-tab.scss',
})
export class RegularItemsTab {
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly fullScreen = inject(LayoutService).fullScreenForms; // R45 AC3

  protected readonly items = signal<RegularItem[] | null>(null);
  /** v16.4 (R69 AC3): this month's checklist above the list — reloaded when an item changes. */
  private readonly checklist = viewChild(RegularChecklist);
  /** v13.3 (UX-PLAN-001): first load failed → error state with Try again. */
  protected readonly loadError = signal(false);
  protected readonly everyLabel = everyLabel;
  protected readonly monthlyTotal = computed(() =>
    (this.items() ?? []).filter((i) => i.every === 1 && i.nextDue).reduce((s, i) => s + i.amount, 0),
  );

  /** v18.5 (R92 AC7): while an item has no due day, the list says what one is for. */
  protected readonly someWithoutDay = computed(() => (this.items() ?? []).some((i) => i.nextDue && !i.dueDay));

  constructor() {
    // R35 AC1: pull to refresh in the installed app
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    this.load();
  }

  protected load(): void {
    this.loadError.set(false);
    this.planService.listItems().subscribe({
      next: (list) => this.items.set(list),
      error: () => this.loadError.set(!this.items()),
    });
  }

  /** "From Nov 2026 · until Mar 2028". */
  protected range(item: RegularItem): string {
    const from = `From ${monthShort(item.startMonth)}`;
    return item.endMonth ? `${from} · until ${monthShort(item.endMonth)}` : from;
  }

  protected next(item: RegularItem): string {
    return item.nextDue ? `Next: ${monthShort(item.nextDue)}` : 'Ended';
  }

  /** " on the 5th" after "Every month"; nothing without a due day. */
  protected onDay(item: RegularItem): string {
    return item.dueDay ? ` on the ${ordinal(item.dueDay)}` : '';
  }

  protected remind(item: RegularItem): string {
    if (!item.dueDay) return 'No due day, no reminder';
    if (!item.remindDays) return 'Reminder off';
    return `Reminder ${REMIND_OPTIONS.find((o) => o.value === item.remindDays)?.label.toLowerCase()}`;
  }

  protected add(): void {
    RegularItemDialog.open(this.dialog, this.fullScreen())
      .pipe(filter(Boolean))
      .subscribe(() => this.changed());
  }

  protected edit(item: RegularItem): void {
    RegularItemDialog.open(this.dialog, this.fullScreen(), { item })
      .pipe(filter(Boolean))
      .subscribe(() => this.changed());
  }

  /** Past months keep their entries (R18 AC5), so no Undo is needed — just a confirmation. */
  protected remove(item: RegularItem): void {
    ConfirmDialog.open(this.dialog, {
      title: `Delete "${item.name}"?`,
      message: 'It is removed from this month (unless already paid) and later months. Past months keep it.',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.planService.deleteItem(item.id)),
      )
      .subscribe(() => {
        this.notification.success(`${item.name} deleted`);
        this.changed();
      });
  }

  /** An item was added, changed or deleted: the list and this month's checklist both reload. */
  private changed(): void {
    this.load();
    this.checklist()?.load();
  }
}
