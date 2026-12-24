import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { DashboardService } from '../../core/services/dashboard.service';
import { Insight } from '../../shared/models';
import { currentMonth } from '../../shared/utils/date.utils';
import { readJson, writeJson } from '../../shared/utils/storage';
import { DashboardLayoutService } from './dashboard-layout.service';
import { HomeMonth } from './home-month';

/** v14.1 (R49 AC4): insight keys I closed, per group and month, on this device. */
const closedKey = (groupId: string, month: string) => `expense-tracker.insights.${groupId}.${month}`;

function readClosed(key: string): string[] {
  const v = readJson(key);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Home's tips (R49): this month's insights, only fetched while the card is shown (a hidden card costs no request). */
@Injectable()
export class HomeInsights {
  private readonly dashboardService = inject(DashboardService);
  private readonly home = inject(HomeMonth);
  private readonly cardLayout = inject(DashboardLayoutService);
  private readonly auth = inject(AuthService);
  private readonly groupId = computed(() => this.auth.userMe()?.group?.id ?? '');

  private readonly all = signal<Insight[]>([]);
  private readonly closed = signal<string[]>([]);
  private request?: Subscription;

  readonly visible = computed(() => {
    const closed = new Set(this.closed());
    return this.all().filter((i) => !closed.has(i.key));
  });

  constructor() {
    // For the current month while the card is on (switching it on in Customise fetches them).
    effect(() => {
      const month = this.home.month();
      const want = this.cardLayout.shown().includes('insights') && month === currentMonth();
      this.home.reloads();
      untracked(() => this.load(want ? month : null));
    });
    effect(() => {
      const group = this.groupId();
      const month = this.home.month();
      untracked(() => this.closed.set(group ? readClosed(closedKey(group, month)) : []));
    });
  }

  /** ✕ on an insight (R49 AC4): hidden for the rest of the month on this device. */
  dismiss(key: string): void {
    const keys = [...this.closed(), key];
    this.closed.set(keys);
    writeJson(closedKey(this.groupId(), this.home.month()), keys);
  }

  private load(month: string | null): void {
    this.request?.unsubscribe();
    if (!month) {
      this.all.set([]);
      return;
    }
    this.request = this.dashboardService.insights(month).subscribe((items) => this.all.set(items));
  }
}
