import { Location } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatChipListboxChange } from '@angular/material/chips';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChangeService } from '../../../core/services/change.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { Change, ChangeArea } from '../../../shared/models';
import { dayKey, dayLabel, timeOf } from '../../../shared/utils/ist-time';
import { maskAmounts } from '../../../shared/utils/privacy';
import { ChangeDetails } from '../change-details/change-details';
import { changeLook } from '../change-look';

type Filter = 'all' | ChangeArea;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'limits', label: 'Limits and budgets' },
  { value: 'savings', label: 'Savings and income' },
  { value: 'regular', label: 'Regular and upcoming' },
  { value: 'expenses', label: 'Expenses' },
];

interface Row {
  item: Change;
  icon: string;
  over: boolean;
  time: string;
  before: string;
  after: string;
  more: string;
  /** The card's second line: "₹15,000 → ₹10,000 · from December on". */
  line: string;
}

function toRow(item: Change): Row {
  const before = item.before && maskAmounts(item.before);
  const after = item.after && maskAmounts(item.after);
  const more = maskAmounts(item.more);
  return {
    item,
    ...changeLook(item.action),
    time: timeOf(item.at),
    before: before ?? '–',
    after: after ?? (item.action === 'deleted' ? 'Deleted' : item.action === 'removed' ? 'Removed' : '–'),
    more,
    line: [before && after ? `${before} → ${after}` : before || after, more].filter(Boolean).join(' · '),
  };
}

/**
 * Changes: who changed or deleted what in the group (v19.6, R104 AC8–AC12, design §63.2; approved design `V18 Design/I11 - Limits per
 * month and changes.html`). Cards by day below 960 px, a table from there. `?show=` = the chosen filter.
 */
@Component({
  selector: 'app-changes-page',
  standalone: false,
  templateUrl: './changes-page.html',
  styleUrl: './changes-page.scss',
})
export class ChangesPage {
  private readonly service = inject(ChangeService);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly route = inject(ActivatedRoute);
  private readonly group = inject(GroupService).group;
  protected readonly layout = inject(LayoutService);

  /** Opened from a page of the app: Back goes there. From a link: to Settings. */
  private readonly cameFromApp = !!this.router.currentNavigation()?.previousNavigation;

  protected readonly filters = FILTERS;
  protected readonly filter = signal<Filter>('all');
  private readonly items = signal<Change[]>([]);
  protected readonly next = signal<string | null>(null);
  protected readonly loaded = signal(false);
  protected readonly loadError = signal(false);
  protected readonly loadingMore = signal(false);
  /** The filter the shown rows belong to. */
  private shown?: Filter;
  private request?: Subscription;

  protected readonly subtitle = computed(() => `Who changed what in ${this.group()?.name ?? 'your group'}. Kept for 12 months.`);

  /** The rows by India day, newest first. */
  protected readonly days = computed(() => {
    const now = new Date();
    const days: { key: string; label: string; rows: Row[] }[] = [];
    for (const item of this.items()) {
      const key = dayKey(item.at);
      if (days.at(-1)?.key !== key) days.push({ key, label: dayLabel(item.at, now), rows: [] });
      days.at(-1)!.rows.push(toRow(item));
    }
    return days;
  });

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((q) => {
      this.filter.set(FILTERS.find((f) => f.value === q.get('show'))?.value ?? 'all');
      if (this.shown !== this.filter()) this.load();
    });
    inject(RefreshService)
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  protected setFilter(change: MatChipListboxChange): void {
    const value = change.value as Filter | undefined;
    // A single-choice listbox lets a tap on the chosen chip clear it: keep the choice instead.
    if (!value) change.source.value = this.filter();
    else if (value !== this.filter()) void this.router.navigate([], { queryParams: { show: value === 'all' ? null : value }, replaceUrl: true });
  }

  protected load(before?: string): void {
    this.request?.unsubscribe(); // an answer to an older filter is dropped
    const wanted = this.filter();
    this.loadingMore.set(!!before);
    this.loadError.set(false);
    if (this.shown !== wanted) this.loaded.set(false); // another filter's rows are not these
    this.request = this.service.list(wanted === 'all' ? null : wanted, before).subscribe({
      next: (page) => {
        this.shown = wanted;
        this.items.update((list) => (before ? [...list, ...page.items] : page.items));
        this.next.set(page.next);
        this.loaded.set(true);
        this.loadingMore.set(false);
      },
      error: () => {
        this.loadingMore.set(false);
        this.loadError.set(!this.loaded()); // the same filter: its rows stay, the message says why
        if (!this.loaded()) this.shown = undefined;
      },
    });
  }

  protected open(item: Change): void {
    ChangeDetails.open(this.popups, item);
  }

  protected back(): void {
    if (this.cameFromApp) this.location.back();
    else void this.router.navigate(['/settings'], { replaceUrl: true });
  }
}
