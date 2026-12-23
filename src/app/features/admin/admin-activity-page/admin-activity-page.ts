import { Component, computed, inject, signal } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatChipListboxChange } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { AdminBadgeService } from '../../../core/services/admin-badge.service';
import { AdminService } from '../../../core/services/admin.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ActivityItem, ActivityJob, ActivityQuery, ActivityTiles } from '../../../shared/models';
import { ActivityDetails } from '../activity-details/activity-details';
import {
  JOB_TITLE,
  StatusLook,
  Tone,
  countOf,
  dayKey,
  dayLabel,
  detailsLine,
  jobIcon,
  jobIconOf,
  statusLook,
  timeOf,
} from './activity-words';

type Filter = 'all' | 'problems' | ActivityJob;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'problems', label: 'Problems' },
  { value: 'backup', label: 'Backups' },
  { value: 'daily', label: 'Reminders' },
  { value: 'export', label: 'Exports' },
  { value: 'error', label: 'Errors' },
];

interface Tile {
  job: ActivityJob;
  name: string;
  icon: string;
  chip: StatusLook;
  /** First line: a bold part, then the rest. */
  strong: string;
  rest: string;
  line2: string;
}

interface Row {
  item: ActivityItem;
  title: string;
  icon: string;
  tone: Tone;
  look: StatusLook;
  time: string;
  short: string;
  long: string;
}

/** "Today" → "today" in the middle of a sentence ("Next: tomorrow 9:00 am"); dates stay as they are. */
const lower = (label: string) => (/^(Today|Yesterday|Tomorrow)$/.test(label) ? label.toLowerCase() : label);

const NONE_YET: StatusLook = { label: 'None yet', icon: 'schedule', tone: 'off' };

/**
 * v17.8 (R83 AC7–AC9, design §43.9; approved design `V18 Design/I2 - Admin activity.html`): Admin › Activity — did
 * the jobs that run without anyone watching actually run? Four tiles (latest status of each job), filter chips, then
 * the 90-day history by day: cards below 960 px, a table from 960 px. A row opens its details (a sheet on the phone,
 * a dialog elsewhere) with what to do for a problem. v17.9 (R84 AC8, design §44.6): a problem stays unread (dot, menu
 * badge, Problems chip) until its details are opened, or Mark all read; opening the page marks nothing.
 */
@Component({
  selector: 'app-admin-activity-page',
  standalone: false,
  templateUrl: './admin-activity-page.html',
  styleUrl: './admin-activity-page.scss',
})
export class AdminActivityPage {
  private readonly admin = inject(AdminService);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  protected readonly layout = inject(LayoutService);

  protected readonly filters = FILTERS;
  protected readonly filter = signal<Filter>('all');
  protected readonly items = signal<ActivityItem[]>([]);
  private readonly tilesData = signal<ActivityTiles | null>(null);
  protected readonly loaded = signal(false);
  protected readonly more = signal(false);
  protected readonly loadingMore = signal(false);
  /** Problems not opened yet — the same number as the menu badge. */
  protected readonly unread = inject(AdminBadgeService).activityUnseen;
  /** Answers to an older filter are dropped. */
  private request = 0;

  protected readonly tiles = computed<Tile[] | null>(() => {
    const t = this.tilesData();
    return t ? buildTiles(t, new Date()) : null;
  });

  /** The history by India day, newest first. */
  protected readonly days = computed(() => {
    const now = new Date();
    const groups: { key: string; label: string; rows: Row[] }[] = [];
    for (const item of this.items()) {
      const key = dayKey(item.at);
      let group = groups.at(-1);
      if (group?.key !== key) {
        group = { key, label: dayLabel(item.at, now), rows: [] };
        groups.push(group);
      }
      const look = statusLook(item.status);
      group.rows.push({
        item,
        title: JOB_TITLE[item.job],
        icon: jobIcon(item),
        tone: look.tone === 'off' ? 'ok' : look.tone, // a grey chip keeps the accent squircle
        look,
        time: timeOf(item.at),
        short: detailsLine(item),
        long: detailsLine(item, true),
      });
    }
    return groups;
  });

  constructor() {
    this.load();
  }

  protected setFilter(change: MatChipListboxChange): void {
    const value = change.value as Filter | undefined;
    // A single-choice listbox lets a tap on the chosen chip clear it: keep the choice instead.
    if (!value) {
      change.source.value = this.filter();
      return;
    }
    if (value === this.filter()) return;
    this.filter.set(value);
    this.load();
  }

  protected loadMore(): void {
    const last = this.items().at(-1);
    if (!last || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.load(last.at);
  }

  protected open(item: ActivityItem): void {
    if (item.unread) {
      this.items.update((list) => list.map((i) => (i.key === item.key ? { ...i, unread: false } : i)));
      this.admin.markActivityRead(item.key).subscribe();
    }
    ActivityDetails.open(this.dialog, this.sheet, this.layout.isPhone(), item);
  }

  protected markAllRead(): void {
    this.admin
      .markAllActivityRead()
      .subscribe(() => this.items.update((list) => list.map((i) => ({ ...i, unread: false }))));
  }

  private load(before?: string): void {
    const id = ++this.request;
    const f = this.filter();
    const query: ActivityQuery = { before };
    if (f === 'problems') query.problems = true;
    else if (f !== 'all') query.job = f;
    this.admin.activity(query).subscribe({
      next: (page) => {
        if (id !== this.request) return;
        this.items.update((list) => (before ? [...list, ...page.items] : page.items));
        if (page.tiles) this.tilesData.set(page.tiles);
        this.more.set(page.more);
        this.loaded.set(true);
        this.loadingMore.set(false);
      },
      error: () => {
        if (id !== this.request) return;
        this.loaded.set(true); // snackbar shown by the interceptor
        this.loadingMore.set(false);
      },
    });
  }
}

function buildTiles(t: ActivityTiles, now: Date): Tile[] {
  const when = (iso: string) => ({ strong: dayLabel(iso, now), rest: `, ${timeOf(iso)}` });

  const b = t.backup;
  const backup: Tile = {
    job: 'backup',
    name: 'Weekly backup',
    icon: jobIconOf('backup'),
    chip: b.status ? statusLook(b.status) : NONE_YET,
    ...(b.status === 'off' ? { strong: 'Backup key not set', rest: '' } : b.at ? when(b.at) : { strong: 'No backup yet', rest: '' }),
    line2: b.nextAt ? `Next: ${lower(dayLabel(b.nextAt, now))}` : 'Set BACKUP_KEY on the server',
  };

  const d = t.daily;
  const sent = d.sent !== null && d.status !== 'missed' ? ` · ${countOf(d.sent)} sent` : '';
  const daily: Tile = {
    job: 'daily',
    name: 'Daily reminders',
    icon: jobIconOf('daily'),
    chip: d.status ? statusLook(d.status) : NONE_YET,
    ...(d.status === 'off'
      ? { strong: 'Notifications are off', rest: '' }
      : d.at
        ? { strong: dayLabel(d.at, now), rest: `, ${timeOf(d.at)}${sent}` }
        : { strong: 'No run yet', rest: '' }),
    line2: d.nextAt ? `Next: ${lower(dayLabel(d.nextAt, now))} ${timeOf(d.nextAt)}` : 'Turned off on the server',
  };

  const e = t.export;
  const exportTile: Tile = {
    job: 'export',
    name: 'Export my data',
    icon: jobIconOf('export'),
    chip: e.failed7
      ? { label: `${countOf(e.failed7)} failed`, icon: 'error', tone: 'over' }
      : e.status
        ? statusLook(e.status)
        : NONE_YET,
    strong: countOf(e.last7),
    rest: ' in the last 7 days',
    line2: e.at ? `Last: ${lower(dayLabel(e.at, now))}, ${timeOf(e.at)}` : 'None in 90 days',
  };

  const r = t.error;
  const repeats = `${countOf(r.repeatsToday)} repeat${r.repeatsToday === 1 ? '' : 's'}`;
  const error: Tile = {
    job: 'error',
    name: 'Server errors',
    icon: jobIconOf('error'),
    chip: r.today
      ? { label: `${countOf(r.today)} today`, icon: 'error', tone: 'over' }
      : { label: 'None today', icon: 'check_circle', tone: 'ok' },
    ...(r.today ? { strong: countOf(r.emailedToday), rest: ` emailed · ${repeats}` } : { strong: 'No errors today', rest: '' }),
    line2: r.yesterday ? `${countOf(r.yesterday)} yesterday` : 'None yesterday',
  };

  return [backup, daily, exportTile, error];
}
