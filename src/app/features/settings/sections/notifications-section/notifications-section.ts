import { Component, computed, inject, signal } from '@angular/core';
import { AppBadgeService } from '../../../../core/services/app-badge.service';
import { AuthService } from '../../../../core/services/auth.service';
import { InstallService } from '../../../../core/services/install.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PushService } from '../../../../core/services/push.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { NotifyPrefs } from '../../../../shared/models';

const DEFAULT_PREFS: NotifyPrefs = { budget: true, recap: true };

/**
 * Settings › Notifications (R28 AC1–AC2, R120 AC11, design §79.4): this device on / off (or why it can't be), then what I want to hear
 * about, saved with my account. The app-icon count (R56 AC3) is a setting of this device. Until v24.0 this was a window.
 */
@Component({
  selector: 'app-notifications-section',
  standalone: false,
  templateUrl: './notifications-section.html',
  styleUrls: ['../../settings-list.scss', '../section.scss'],
})
export class NotificationsSection {
  protected readonly push = inject(PushService);
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly settingsService = inject(SettingsService);
  protected readonly deviceName = inject(InstallService).isIos ? 'this iPhone' : 'this device';
  protected readonly badgeSupported = inject(AppBadgeService).supported;
  protected readonly appBadge = computed(() => this.settingsService.settings().appBadge);
  protected readonly state = this.push.state;
  // Defaults first: a session from an older server may lack `recap` (R32) → shown as on, like the server's default.
  protected readonly prefs = signal<NotifyPrefs>({ ...DEFAULT_PREFS, ...this.auth.userMe()?.user.notify });
  /** Turn on / off / test in progress. */
  protected readonly busy = signal<'enable' | 'disable' | 'test' | null>(null);
  protected readonly savingPrefs = signal(false);
  /** R77 AC7: only owners approve join requests, so only they see that row. */
  protected readonly isOwner = this.auth.isOwner;

  protected readonly deviceIcon = computed(() => {
    switch (this.state()) {
      case 'on':
        return 'notifications_active';
      case 'off':
        return 'notifications_off';
      case 'blocked':
        return 'block';
      case 'needs-install':
        return 'install_mobile';
      case 'unavailable':
        return 'cloud_off';
      default:
        return 'info';
    }
  });

  protected readonly canSwitch = computed(() => this.state() === 'on' || this.state() === 'off');
  protected readonly deviceLine = computed(() => {
    switch (this.state()) {
      case 'on':
        return 'Notifications are on';
      case 'off':
        return 'Notifications are off';
      case 'blocked':
        return 'Blocked. Allow notifications for this app in your browser or phone settings, then come back here.';
      case 'needs-install':
        return 'Install the app first. On iPhone, notifications only work in the Home Screen app: tap Share → “Add to Home Screen”, open it from there, then turn them on here.';
      case 'unavailable':
        return 'Notifications aren’t available on this server.';
      default:
        return 'This browser can’t show notifications.';
    }
  });

  constructor() {
    this.push.prefetchKey(); // so "Turn on" reaches the browser prompt without waiting (iPhone gesture rule)
  }

  protected setDevice(on: boolean): void {
    void (on ? this.turnOn() : this.turnOff());
  }

  /** R56 AC3: off clears the badge at once (AppBadgeService follows the setting). */
  protected setAppBadge(appBadge: boolean): void {
    this.settingsService.update({ appBadge });
  }

  /** Straight from the tap — no awaits before the browser's permission prompt. */
  private async turnOn(): Promise<void> {
    this.busy.set('enable');
    try {
      const outcome = await this.push.enable();
      if (outcome === 'on') this.notification.success('Notifications are on for this device');
      else if (outcome === 'dismissed') this.notification.success('Not turned on — you can try again any time.');
    } catch {
      this.notification.error("Couldn't turn on notifications. Please try again.");
    } finally {
      this.busy.set(null);
    }
  }

  private async turnOff(): Promise<void> {
    this.busy.set('disable');
    try {
      await this.push.disable();
      this.notification.success('Notifications are off for this device');
    } catch {
      // the interceptor already showed the error
    } finally {
      this.busy.set(null);
    }
  }

  protected async sendTest(): Promise<void> {
    this.busy.set('test');
    try {
      await this.push.sendTest();
      this.notification.success('Test sent — it should arrive in a few seconds');
    } catch {
      this.notification.error("Couldn't send the test notification. Please try again.");
    } finally {
      this.busy.set(null);
    }
  }

  protected setBudget(budget: boolean): void {
    this.savePrefs({ ...this.prefs(), budget });
  }

  protected setRecap(recap: boolean): void {
    this.savePrefs({ ...this.prefs(), recap });
  }

  /** Shows the change at once; a failed save puts the old value back (the interceptor shows the error). */
  private savePrefs(prefs: NotifyPrefs): void {
    const before = this.prefs();
    this.prefs.set(prefs);
    this.savingPrefs.set(true);
    this.push.savePrefs(prefs).then(
      () => this.savingPrefs.set(false),
      () => {
        this.prefs.set(before);
        this.savingPrefs.set(false);
      },
    );
  }
}
