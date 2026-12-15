import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { filter, map, switchMap, tap } from 'rxjs';
import { APP_VERSION } from '../../../core/app-version';
import { AppBadgeService } from '../../../core/services/app-badge.service';
import { AppUpdateService } from '../../../core/services/app-update.service';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { InstallService } from '../../../core/services/install.service';
import { LayoutService } from '../../../core/services/layout.service';
import { haptic } from '../../../shared/utils/motion';
import { PasskeyService } from '../../../core/services/passkey.service';
import { PushService } from '../../../core/services/push.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ColourTheme, Density, SettingsService, TextSize, ThemePreference } from '../../../core/services/settings.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { TabBarItem } from '../../../shared/components/tab-bar/tab-bar';
import { GroupMember } from '../../../shared/models';
import { ChangePinDialog } from '../change-pin-dialog/change-pin-dialog';
import { EditNameDialog } from '../edit-name-dialog/edit-name-dialog';
import { NotificationsDialog } from '../notifications-dialog/notifications-dialog';
import { SAFE_TO_SPEND_OPTIONS, SafeToSpendDialog } from '../safe-to-spend-dialog/safe-to-spend-dialog';
import { toSignal } from '@angular/core/rxjs-interop';
import { CategoryService } from '../../../core/services/category.service';
import { PasskeysDialog } from '../passkeys-dialog/passkeys-dialog';
import { EmailDialog } from '../../../shared/components/email-dialog/email-dialog';

interface ThemeOption {
  value: ThemePreference;
  label: string;
  icon: string;
}

export type SettingsTab = 'profile' | 'spending' | 'app' | 'security';

const ALL_TABS: readonly TabBarItem<SettingsTab>[] = [
  // v16.5 (R70 AC2): sentence case (DESIGN.md §7)
  { value: 'profile', label: 'Profile & group', icon: 'group' },
  { value: 'spending', label: 'Spending & plan', icon: 'trending_up' },
  { value: 'app', label: 'App & display', icon: 'desktop_windows' },
  { value: 'security', label: 'Security & account', icon: 'shield' },
];

/** A choice in a segmented control (R47): the selected one shows a ✓ (NFR5). */
interface Choice<T> {
  value: T;
  label: string;
}

/**
 * Settings (R11, R13 AC4; v6 grouped-list layout R25 AC1, design §14.4; v14.4 tabs R60, design §26).
 * Four tabs, the chosen one in `?tab=` (like the Plan page): Profile & group · Spending & plan · App & display ·
 * Security & account. v16.5 (R70): the phone shows a hub list instead, each section a sub-page.
 * - Profile + Account (server): name (dialog), read-only mobile + group, change PIN (dialog), sign out (all).
 *   The admin sees username, Change password, sign out.
 * - Group (active members only, R13 AC7): code to invite, join requests to approve / reject, members.
 * - Manage: Budgets / Categories (their way in on the phone).
 * - App (this device): theme (R11), Check for update (R24), installed / Install app / install hint (R16 AC6).
 */
@Component({
  selector: 'app-settings-page',
  standalone: false,
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
})
export class SettingsPage {
  private readonly settingsService = inject(SettingsService);
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly groupService = inject(GroupService);
  private readonly appUpdate = inject(AppUpdateService);

  protected readonly me = this.auth.me;
  protected readonly userMe = this.auth.userMe;
  protected readonly group = this.groupService.group;

  // ---- Tabs (R60 AC1): Spending & Plan only for active members (it needs the group) ----
  private readonly route = inject(ActivatedRoute);
  protected readonly tabs = computed(() => ALL_TABS.filter((t) => t.value !== 'spending' || !!this.group()));
  private readonly requestedTab = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('tab'))), {
    initialValue: null,
  });
  /** An unknown or unavailable ?tab= falls back to Profile & group (the phone: the hub). */
  protected readonly tab = computed<SettingsTab>(() => {
    const wanted = this.requestedTab();
    return this.tabs().find((t) => t.value === wanted)?.value ?? 'profile';
  });

  // ---- v16.5 (R70 AC1, design §31.12): on the phone, /settings is one grouped list (the hub); ?tab= is a sub-page ----
  protected readonly isPhone = inject(LayoutService).isPhone;
  /** Phone + no known ?tab= → the hub. */
  protected readonly hub = computed(() => this.isPhone() && !this.tabs().some((t) => t.value === this.requestedTab()));
  /** The sub-page title on the phone (also names its region). */
  protected readonly tabLabel = computed(() => ALL_TABS.find((t) => t.value === this.tab())?.label ?? 'Settings');
  /** The member's line under their name on the hub: "Home group · Owner". */
  protected readonly roleLine = computed(() => {
    const m = this.userMe();
    if (!m?.group) return '';
    return `${m.group.name} · ${m.user.role === 'owner' ? 'Owner' : 'Member'}`;
  });

  protected backToHub(): void {
    void this.router.navigate(['/settings']);
  }

  protected select(tab: string): void {
    // replaceUrl like the Plan page: switching tabs doesn't pile up history entries.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'profile' ? null : tab },
      replaceUrl: true,
    });
  }

  protected readonly adminName = computed(() => {
    const m = this.me();
    return m?.kind === 'admin' ? m.username : '';
  });
  /** "Only Owner (Mohan) can change group settings." */
  protected readonly ownerName = computed(() => this.group()?.members.find((p) => p.role === 'owner')?.name ?? null);
  /** Join request being approved / rejected (disables its buttons). */
  protected readonly busyId = signal<string | null>(null);

  protected readonly themeOptions: readonly ThemeOption[] = [
    { value: 'system', label: 'System', icon: 'brightness_auto' },
    { value: 'light', label: 'Light', icon: 'light_mode' },
    { value: 'dark', label: 'Dark', icon: 'dark_mode' },
  ];
  protected readonly theme = computed(() => this.settingsService.settings().theme);

  // v16.0 (R65 AC3, design §31.3): the colour theme — this device only, like the theme.
  protected readonly colourOptions: readonly Choice<ColourTheme>[] = [
    { value: 'mint', label: 'Mint' },
    { value: 'ocean', label: 'Ocean' },
    { value: 'violet', label: 'Violet' },
  ];
  protected readonly colour = computed(() => this.settingsService.settings().palette);

  // v14.0 (R47): text size + density — this device only, like the theme.
  protected readonly textSizeOptions: readonly Choice<TextSize>[] = [
    { value: 'small', label: 'Small' },
    { value: 'default', label: 'Default' },
    { value: 'large', label: 'Large' },
    { value: 'larger', label: 'Larger' },
  ];
  protected readonly densityOptions: readonly Choice<Density>[] = [
    { value: 'comfortable', label: 'Comfortable' },
    { value: 'compact', label: 'Compact' },
  ];
  protected readonly textSize = computed(() => this.settingsService.settings().textSize);
  protected readonly density = computed(() => this.settingsService.settings().density);
  protected readonly startHidden = computed(() => this.settingsService.settings().startHidden);
  /** v14.3 (R59 AC3). */
  protected readonly confirmTableEdits = computed(() => this.settingsService.settings().confirmTableEdits);
  /** v14.2 (R56 AC3). */
  protected readonly appBadge = computed(() => this.settingsService.settings().appBadge);
  /** v16.8 (R73 AC5): only on touch devices (no hover) — a laptop has nothing to tap. */
  protected readonly haptics = computed(() => this.settingsService.settings().haptics);
  private readonly hasHover = inject(LayoutService).hasHover;
  protected readonly showHaptics = computed(() => !this.hasHover());
  protected readonly badgeSupported = inject(AppBadgeService).supported;

  constructor() {
    // Fresh members / join requests each time Settings opens (the cached copy may be minutes old).
    if (this.userMe()?.status === 'active') this.groupService.refresh().subscribe({ error: () => undefined });
  }

  /** "Mohan Babu" → "MB" — profile and member avatars. */
  protected initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  // ---- Account (R13 AC4): name + PIN open dialogs (v6) ----
  protected editName(): void {
    EditNameDialog.open(this.dialog, this.userMe()?.user.name ?? '').subscribe();
  }

  protected changePin(): void {
    ChangePinDialog.open(this.dialog).subscribe();
  }

  // ---- Fingerprint / Face ID (R26 AC3–AC4) — row hidden when the browser can't do passkeys ----
  protected readonly passkeys = inject(PasskeyService);

  /** R61 AC7: add or change the email for PIN reset. */
  protected openEmail(): void {
    EmailDialog.open(this.dialog, { current: this.userMe()?.user.email ?? null }).subscribe();
  }

  protected openPasskeys(): void {
    PasskeysDialog.open(this.dialog);
  }

  // ---- Group (R13 AC7) ----
  protected copyCode(code: string): void {
    // Clipboard API needs https or localhost; on plain-http LAN testing it is missing → say so.
    if (!navigator.clipboard) {
      this.notification.error(`Copy not available here — the code is ${code}`);
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => this.notification.success('Group code copied'),
      () => this.notification.error(`Couldn't copy — the code is ${code}`),
    );
  }

  /** v16.7 (R72 AC4): the phone's share sheet (WhatsApp, Messages…); where there is none, copy the code instead. */
  protected shareInvite(code: string, groupName: string): void {
    if (typeof navigator.share !== 'function') {
      this.copyCode(code);
      return;
    }
    navigator
      .share({ title: 'Join ' + groupName, text: `Join "${groupName}" on ExpenseTracker — use the group code ${code} when you create your account.` })
      .catch(() => undefined); // closing the share sheet is not an error
  }

  protected approve(member: GroupMember): void {
    this.busyId.set(member.id);
    this.groupService.approve(member.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.notification.success(`${member.name} can now see the group's expenses`);
      },
      error: () => this.busyId.set(null),
    });
  }

  protected reject(member: GroupMember): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Reject join request?',
      message: `${member.name}'s account (+91 ${member.mobile}) will be removed. They can register again later.`,
      confirmText: 'Reject',
      destructive: true,
    })
      .pipe(filter(Boolean), tap(() => this.busyId.set(member.id)), switchMap(() => this.groupService.reject(member.id)))
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.notification.success('Request rejected');
        },
        error: () => this.busyId.set(null),
      });
  }

  protected signOut(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/welcome'));
  }

  // ---- Sign out of all devices (R13 AC1a) ----
  protected readonly signingOutAll = signal(false);

  protected signOutAll(): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Sign out of all devices?',
      message: 'You will be signed out everywhere, including this device, and will need to sign in again on each one.',
      confirmText: 'Sign out everywhere',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        tap(() => this.signingOutAll.set(true)),
        switchMap(() => this.auth.logoutAll()),
      )
      .subscribe({
        next: () => {
          this.notification.success('Signed out of all devices');
          void this.router.navigateByUrl('/welcome');
        },
        // Error snackbar comes from the interceptor; stay signed in so the user can retry.
        error: () => this.signingOutAll.set(false),
      });
  }

  // ---- Notifications (R28 AC1) ----
  private readonly push = inject(PushService);

  protected readonly pushLabel = computed(() => {
    switch (this.push.state()) {
      case 'on':
        return 'On for this device';
      case 'off':
        return 'Off — upcoming payments and budget warnings';
      case 'blocked':
        return 'Blocked in your browser settings';
      case 'needs-install':
        return 'Install the app first';
      case 'unavailable':
        return 'Not available on this server';
      default:
        return 'Not supported in this browser';
    }
  });

  protected openNotifications(): void {
    NotificationsDialog.open(this.dialog);
  }

  /** v16.8 (R73 AC6): Home's "Turn on reminders" → ?tab=app&open=notifications opens the dialog once. */
  private readonly requestedOpen = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('open'))), {
    initialValue: null,
  });
  private readonly openParam = effect(() => {
    if (this.requestedOpen() !== 'notifications' || !this.userMe()) return;
    untracked(() => {
      void this.router.navigate([], { relativeTo: this.route, queryParams: { open: null }, queryParamsHandling: 'merge', replaceUrl: true });
      this.openNotifications();
    });
  });

  // ---- Spending (v12, R43, design §21.7) ----
  protected readonly isOwner = this.auth.isOwner;
  protected readonly excludeOn = this.groupService.excludeNotCounted;
  protected readonly savingExclude = signal(false);
  private readonly categories = toSignal(inject(CategoryService).getAll(), { initialValue: [] });
  protected readonly notCountedName = computed(() => {
    const id = this.groupService.notCountedCategoryId();
    return id ? (this.categories().find((c) => c.id === id)?.name ?? null) : null;
  });
  protected readonly safeToSpendLabel = computed(
    () => SAFE_TO_SPEND_OPTIONS.find((o) => o.value === this.auth.safeToSpend())?.label ?? '',
  );

  /** R43 AC1 (owner): the server is the truth — on error the group (and so the toggle) is re-read. */
  protected setExclude(on: boolean): void {
    this.savingExclude.set(true);
    this.groupService.updateSettings(on).subscribe({
      next: () => {
        this.savingExclude.set(false);
        this.notification.success(on ? 'Not-counted expenses are left out of totals' : 'Not-counted expenses now count in totals');
      },
      error: () => {
        this.savingExclude.set(false);
        this.groupService.refresh().subscribe({ error: () => undefined });
      },
    });
  }

  protected openSafeToSpend(): void {
    SafeToSpendDialog.open(this.dialog);
  }

  // ---- App (R16 AC6) ----
  protected readonly install = inject(InstallService);

  protected installApp(): void {
    void this.install.install().then((outcome) => {
      // On success the browser shows its own confirmation and `appinstalled` switches the row to "Installed".
      if (outcome === 'dismissed') this.notification.success('No problem — you can install it later from here.');
    });
  }

  // ---- Check for update (R24, design §14.3) ----
  protected readonly checkingUpdate = signal(false);
  protected readonly appVersion = APP_VERSION; // R24 AC3: which version is running

  protected checkForUpdate(): void {
    this.checkingUpdate.set(true);
    // On success the page reloads; we only get past this when it failed (the service shows the snackbar).
    void this.appUpdate.checkNow().finally(() => this.checkingUpdate.set(false));
  }

  protected setTheme(theme: ThemePreference): void {
    this.settingsService.update({ theme });
  }

  protected setColour(palette: ColourTheme): void {
    this.settingsService.update({ palette });
  }

  protected setTextSize(textSize: TextSize): void {
    this.settingsService.update({ textSize });
  }

  protected setDensity(density: Density): void {
    this.settingsService.update({ density });
  }

  /** R48 AC3: switching it on also hides the amounts now — what you choose is what you see. */
  protected setConfirmTableEdits(confirmTableEdits: boolean): void {
    this.settingsService.update({ confirmTableEdits });
  }

  /** R56 AC3: off clears the badge at once (AppBadgeService follows the setting). */
  protected setHaptics(haptics: boolean): void {
    this.settingsService.update({ haptics });
    if (haptics) haptic(); // feel it right away (this runs inside the toggle's tap)
  }

  protected setAppBadge(appBadge: boolean): void {
    this.settingsService.update({ appBadge });
  }

  protected setStartHidden(startHidden: boolean): void {
    this.settingsService.update(startHidden ? { startHidden, hideAmounts: true } : { startHidden });
  }
}
