import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription, merge } from 'rxjs';
import { Insight } from '../../shared/models';
import { currentMonth } from '../../shared/utils/date.utils';
import { readJson, writeJson } from '../../shared/utils/storage';
import { DashboardService } from './dashboard.service';
import { ExpenseEventsService } from './expense-events.service';
import { NotificationInboxService } from './notification-inbox.service';
import { RefreshService } from './refresh.service';

/** Keys closed (R49 AC4) or seen on this device, per group and month. */
type Kept = 'insights' | 'insights-seen';

/**
 * This month's insights (R49; since v23.3 on top of Notifications, R118 AC8, design §77.4). The bell counts the ones not seen
 * yet; opening the list makes them seen. Read when a member comes in, after an expense is added, on refresh and by the list.
 */
@Injectable({ providedIn: 'root' })
export class InsightsService {
  private readonly dashboard = inject(DashboardService);
  private readonly member = inject(NotificationInboxService).memberKey;
  private readonly all = signal<Insight[]>([]);
  private readonly closed = signal<string[]>([]);
  private readonly seen = signal<string[]>([]);
  private request?: Subscription;

  readonly visible = computed(() => this.all().filter((i) => !this.closed().includes(i.key)));
  /** There were some today, also when all are closed. */
  readonly any = computed(() => this.all().length > 0);
  readonly fresh = computed(() => this.visible().filter((i) => !this.seen().includes(i.key)).length);

  constructor() {
    effect(() => {
      this.member();
      untracked(() => {
        this.all.set([]); // never the previous account's
        this.load();
      });
    });
    const events = inject(ExpenseEventsService);
    merge(events.added$, events.changed$, inject(RefreshService).refresh$).subscribe(() => this.load());
  }

  load(): void {
    this.request?.unsubscribe();
    if (!this.member()) return;
    this.closed.set(this.read('insights'));
    this.seen.set(this.read('insights-seen'));
    this.request = this.dashboard.insights(currentMonth()).subscribe((items) => this.all.set(items));
  }

  /** ✕: hidden for the rest of the month on this device. */
  dismiss(key: string): void {
    this.keep('insights', this.closed, [key]);
  }

  /** The list is open: the bell stops counting these. */
  markSeen(): void {
    const keys = this.visible().map((i) => i.key).filter((k) => !this.seen().includes(k));
    if (keys.length) this.keep('insights-seen', this.seen, keys);
  }

  private keep(what: Kept, list: typeof this.closed, keys: string[]): void {
    list.update((old) => [...old, ...keys]);
    writeJson(this.key(what), list());
  }

  private read(what: Kept): string[] {
    const v = readJson(this.key(what));
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  }

  private key(what: Kept): string {
    return `expense-tracker.${what}.${this.member()?.split('|')[1]}.${currentMonth()}`;
  }
}
