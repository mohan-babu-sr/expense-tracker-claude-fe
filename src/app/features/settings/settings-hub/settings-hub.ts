import { Component, computed, inject, input, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { APP_VERSION } from '../../../core/app-version';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { PushService } from '../../../core/services/push.service';
import { SettingsService } from '../../../core/services/settings.service';
import { NotCountedSheet, notCountedValue } from '../not-counted-sheet/not-counted-sheet';
import { NotificationsDialog } from '../notifications-dialog/notifications-dialog';
import { SAFE_TO_SPEND_OPTIONS, SafeToSpendDialog } from '../safe-to-spend-dialog/safe-to-spend-dialog';
import { SectionKey, SettingsSection } from '../settings-sections';

const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' } as const;
const COLOUR_LABEL = { mint: 'Mint', ocean: 'Ocean', violet: 'Violet' } as const;

/**
 * Settings hub — phone + tablet `/settings` (R74 AC2, design §34.3): the profile card, short groups whose rows show
 * how things are set now, one Sign out row. Safe to spend and Notifications open their popup straight from here
 * (one tap, §34.2); every other row opens its section. Search arrives in T290.
 */
@Component({
  selector: 'app-settings-hub',
  standalone: false,
  templateUrl: './settings-hub.html',
  styleUrls: ['../settings-list.scss', './settings-hub.scss'],
})
export class SettingsHub {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);
  private readonly groupService = inject(GroupService);
  private readonly push = inject(PushService);
  private readonly settings = inject(SettingsService).settings;

  /** The sections this person may open (the shell filters by role). */
  readonly sections = input.required<readonly SettingsSection[]>();
  readonly signOut = output<void>();

  protected readonly userMe = this.auth.userMe;
  protected readonly group = this.groupService.group;
  protected readonly adminName = computed(() => {
    const m = this.auth.me();
    return m?.kind === 'admin' ? m.username : '';
  });
  /** "Home group · Owner". */
  protected readonly roleLine = computed(() => {
    const m = this.userMe();
    if (!m?.group) return '';
    return `${m.group.name} · ${m.user.role === 'owner' ? 'Owner' : 'Member'}`;
  });

  /** Group + Money & alerts only for an active member (the same rule as their sections). */
  protected readonly member = computed(() => this.sections().some((s) => s.key === 'members'));
  protected readonly has = (key: SectionKey) => this.sections().some((s) => s.key === key);
  protected readonly title = (key: SectionKey) => this.sections().find((s) => s.key === key)?.title ?? '';
  protected readonly icon = (key: SectionKey) => this.sections().find((s) => s.key === key)?.icon ?? '';

  // ---- Values (design §34.3) ----
  protected readonly people = computed(() => {
    const n = this.group()?.members.length ?? 0;
    return `${n} ${n === 1 ? 'person' : 'people'} · invite code`;
  });
  protected readonly pending = computed(() => this.group()?.pending.length ?? 0);

  // Only a member may read the categories (the admin has no group → no request).
  private readonly categories = toSignal(
    this.auth.userMe()?.status === 'active' ? inject(CategoryService).getAll() : of([]),
    { initialValue: [] },
  );
  protected readonly notCounted = computed(() =>
    notCountedValue(this.groupService.excludeNotCounted(), this.groupService.notCountedCategoryId(), this.categories()),
  );

  protected readonly safeToSpend = computed(
    () => SAFE_TO_SPEND_OPTIONS.find((o) => o.value === this.auth.safeToSpend())?.short ?? '',
  );

  /** "Off" while this device gets none; else how many kinds are on (3, or 4 for an owner — R77 AC7 join requests). */
  protected readonly notifications = computed(() => {
    const me = this.userMe();
    const notify = me?.user.notify;
    if (this.push.state() !== 'on' || !notify) return 'Off';
    const kinds = [notify.upcoming, notify.budget, notify.recap];
    if (me?.user.role === 'owner') kinds.push(notify.join !== false); // an older server without `join` = on
    return `${kinds.filter(Boolean).length} of ${kinds.length} on`;
  });

  protected readonly look = computed(() => `${THEME_LABEL[this.settings().theme]} · ${COLOUR_LABEL[this.settings().palette]}`);
  protected readonly version = APP_VERSION;

  protected openSafeToSpend(): void {
    SafeToSpendDialog.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }

  protected openNotCounted(): void {
    NotCountedSheet.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }

  protected openNotifications(): void {
    NotificationsDialog.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }
}
