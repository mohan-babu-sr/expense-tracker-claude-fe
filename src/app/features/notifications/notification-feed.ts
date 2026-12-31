import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatChipListboxChange } from '@angular/material/chips';
import { Router, UrlTree } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { LayoutService } from '../../core/services/layout.service';
import { NotificationInboxService } from '../../core/services/notification-inbox.service';
import { NotificationService } from '../../core/services/notification.service';
import { PushService } from '../../core/services/push.service';
import { RefreshService } from '../../core/services/refresh.service';
import { AppNotification, NotificationFilter } from '../../shared/models';
import { dayKey, dayLabel, timeOf } from '../../shared/utils/ist-time';
import { ClearNotificationsSheet } from './clear-notifications-sheet/clear-notifications-sheet';
import { ResponsiveDialogService } from '../../core/services/responsive-dialog.service';

const FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'payments', label: 'Payments' },
  { value: 'budgets', label: 'Budgets' },
  { value: 'group', label: 'Group' },
];

type Tone = 'accent' | 'warn' | 'over';

interface Row {
  item: AppNotification;
  icon: string;
  tone: Tone;
  time: string;
  link: UrlTree;
}

/** The kind's icon and colour (design §44.4). The colour only repeats what the title says (NFR5). */
function look({ kind, title }: AppNotification): { icon: string; tone: Tone } {
  switch (kind) {
    case 'upcoming':
      return /overdue/i.test(title) ? { icon: 'event_busy', tone: 'over' } : { icon: 'event_upcoming', tone: 'accent' };
    case 'regular': // v18.5 (R92 AC4)
      return /overdue/i.test(title) ? { icon: 'event_busy', tone: 'over' } : { icon: 'event_repeat', tone: 'accent' };
    case 'budget':
      return { icon: 'savings', tone: /exceeded|over its/i.test(title) ? 'over' : 'warn' };
    case 'limit':
      return { icon: 'account_balance_wallet', tone: /over your/i.test(title) ? 'over' : 'accent' };
    case 'recap':
      return { icon: 'insights', tone: 'accent' };
    case 'join':
      return { icon: 'person_add', tone: 'accent' };
    case 'transfer': // v19.0 (R98 AC5)
      return { icon: 'swap_horiz', tone: 'accent' };
    case 'expense': // v19.7 (R105 AC4)
      return { icon: 'receipt_long', tone: 'accent' };
    case 'card': // v26.0 (R122 AC18, AC20)
      if (/late$/.test(title)) return { icon: 'warning', tone: 'over' };
      return / due /.test(title) ? { icon: 'credit_card', tone: 'warn' } : { icon: /new bill$/.test(title) ? 'receipt_long' : 'credit_card', tone: 'accent' };
    case 'savings': // v26.2 (R127 AC9)
      return { icon: 'flag', tone: 'accent' };
    case 'auto': // v26.2 (R126 AC5, AC8)
      return /not added|not automatic/.test(title) ? { icon: 'error', tone: 'warn' } : { icon: 'event_available', tone: 'accent' };
    default:
      return { icon: 'verified_user', tone: 'accent' };
  }
}

/** Budget and limit warnings from before v20.4 have no month: the one they were sent in (R112 AC2). */
const urlOf = ({ kind, url, at }: AppNotification): string =>
  (kind === 'budget' || kind === 'limit') && url === '/budgets' ? `${url}?month=${dayKey(at).slice(0, 7)}` : url;

/**
 * The Notifications list: what is shown and what can be done with it (v17.9, R84 AC3–AC5, design §44.4; v18.9: moved out of the
 * page, §56). Provided by the component that shows it (page or side panel), so each one has its own filter and rows.
 * The notifications this member's phone got, newest first by India day. A row stays unread until it is tapped (it then opens the
 * page the phone notification opens) or Mark all read; opening the list marks nothing.
 */
@Injectable()
export class NotificationFeed {
  private readonly inbox = inject(NotificationInboxService);
  private readonly router = inject(Router);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly notify = inject(NotificationService);
  private readonly push = inject(PushService);
  private readonly refresher = inject(RefreshService);
  readonly isPhone = inject(LayoutService).isPhone;

  readonly filters = FILTERS;
  readonly filter = signal<NotificationFilter>('all');
  private readonly items = signal<AppNotification[]>([]);
  readonly loaded = signal(false);
  /** v19.2 (R100 AC1): nothing to show for the chosen filter because it could not load. */
  readonly loadError = signal(false);
  /** The filter the shown rows belong to. */
  private shownFilter?: NotificationFilter;
  readonly more = signal(false);
  readonly loadingMore = signal(false);
  readonly busy = signal(false);
  readonly unread = this.inbox.unread;
  /** The unread count the shown rows belong to: a higher one means something new arrived. */
  private known = 0;
  private request?: Subscription;

  readonly subtitle = computed(() => (this.unread() ? `${this.unread()} unread · last 90 days` : 'Last 90 days'));

  /** AC5: only where this device could show notifications and doesn't. */
  readonly canTurnOn = computed(() => ['off', 'blocked', 'needs-install'].includes(this.push.state()));

  readonly days = computed(() => {
    const now = new Date();
    const groups: { key: string; label: string; rows: Row[] }[] = [];
    for (const item of this.items()) {
      const key = dayKey(item.at);
      let group = groups.at(-1);
      if (group?.key !== key) {
        group = { key, label: dayLabel(item.at, now), rows: [] };
        groups.push(group);
      }
      group.rows.push({ item, ...look(item), time: timeOf(item.at), link: this.router.parseUrl(urlOf(item)) });
    }
    return groups;
  });

  constructor() {
    this.load();
    this.refresher
      .refresh$.pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
    // A push while the page is open, or the app back in front with something new → show it.
    effect(() => {
      const unread = this.unread();
      untracked(() => {
        if (this.loaded() && unread > this.known) this.load();
        this.known = unread;
      });
    });
  }

  setFilter(change: MatChipListboxChange): void {
    const value = change.value as NotificationFilter | undefined;
    // A single-choice listbox lets a tap on the chosen chip clear it: keep the choice instead.
    if (!value) {
      change.source.value = this.filter();
      return;
    }
    if (value === this.filter()) return;
    this.filter.set(value);
    this.load();
  }

  loadMore(): void {
    const last = this.items().at(-1);
    if (last && !this.loadingMore()) this.load(last.at);
  }

  /** v19.2 (R100 AC5): the page a row points to is open already → it loads again (the link alone does nothing then). */
  refreshIfOpen(item: AppNotification): void {
    const path = (url: string) => url.split(/[?#]/)[0];
    if (path(this.router.url) === path(item.url)) this.refresher.refresh();
  }

  /** The link itself opens the page; this only marks the row read (R84 AC4). */
  open(item: AppNotification): void {
    if (item.readAt) return;
    this.items.update((list) => list.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n)));
    this.inbox.read(item.id);
  }

  markAllRead(): void {
    this.busy.set(true);
    this.inbox.readAll().subscribe({
      next: () => {
        this.busy.set(false);
        this.load(); // the Unread filter is now empty; elsewhere the dots go
      },
      error: () => this.busy.set(false), // message shown by the interceptor
    });
  }

  clearAll(): void {
    const n = this.items().length;
    // The number only when the whole list is on screen.
    const what = this.filter() !== 'all' || this.more() ? 'All of them go' : n === 1 ? 'The only one goes' : `All ${n} go`;
    ClearNotificationsSheet.open(this.popups, { what })
      .pipe(filter(Boolean))
      .subscribe(() => {
        this.busy.set(true);
        this.inbox.clear().subscribe({
          next: () => {
            this.busy.set(false);
            this.request?.unsubscribe();
            this.items.set([]);
            this.more.set(false);
            this.notify.success('Notifications cleared');
          },
          error: () => this.busy.set(false),
        });
      });
  }

  /** AC5: Settings › Notifications (turn on / blocked / install on iPhone first). */
  turnOn(): void {
    void this.router.navigate(['/settings'], { queryParams: { tab: 'notifications' } });
  }

  load(before?: string): void {
    this.request?.unsubscribe(); // an answer to an older filter is dropped
    this.loadingMore.set(!!before);
    this.loadError.set(false);
    const wanted = this.filter();
    this.request = this.inbox.list(wanted, before).subscribe({
      next: (page) => {
        this.known = page.unread;
        this.shownFilter = wanted;
        this.items.update((list) => (before ? [...list, ...page.items] : page.items));
        this.more.set(page.more);
        this.loaded.set(true);
        this.loadingMore.set(false);
      },
      error: () => {
        this.loadingMore.set(false);
        // Same filter: the rows stay (the snackbar says why). Another filter: its rows are not these.
        if (this.shownFilter === wanted) return;
        this.items.set([]);
        this.more.set(false);
        this.shownFilter = undefined;
        this.loaded.set(false);
        this.loadError.set(true);
      },
    });
  }
}
