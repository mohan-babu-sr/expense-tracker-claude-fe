import { Component, computed, inject, signal } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSlideToggleChange } from '@angular/material/slide-toggle';
import { AppBadgeService } from '../../../core/services/app-badge.service';
import { AuthService } from '../../../core/services/auth.service';
import { InstallService } from '../../../core/services/install.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PushService } from '../../../core/services/push.service';
import { SettingsService } from '../../../core/services/settings.service';
import { NOTIFY_DAYS_BEFORE, NotifyDaysBefore, NotifyPrefs } from '../../../shared/models';

const DEFAULT_PREFS: NotifyPrefs = { upcoming: true, daysBefore: 3, budget: true, recap: true, join: true };

/**
 * Settings › Money & alerts › Notifications (R28 AC1–AC2, AC6, design §16.5).
 * Top: this device On / Off (or why it can't be). Below: what I want notifications about — saved with my account,
 * so they apply to all my devices. v16.9 (R74 AC9, AC13, design §34.6): always shown, plus the app-icon count
 * (R56 AC3, a setting of this device); a bottom sheet on the phone, a dialog elsewhere — the house opener.
 */
@Component({
  selector: 'app-notifications-dialog',
  standalone: false,
  templateUrl: './notifications-dialog.html',
  styleUrls: ['../settings-dialog.scss', './notifications-dialog.scss'],
})
export class NotificationsDialog {
  protected readonly push = inject(PushService);
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly settingsService = inject(SettingsService);
  private readonly dialogRef = inject(MatDialogRef<NotificationsDialog>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<NotificationsDialog>, { optional: true });

  protected readonly deviceName = inject(InstallService).isIos ? 'This iPhone' : 'This device';
  protected readonly badgeSupported = inject(AppBadgeService).supported;
  protected readonly appBadge = computed(() => this.settingsService.settings().appBadge);
  protected readonly state = this.push.state;
  protected readonly daysOptions = NOTIFY_DAYS_BEFORE;
  // Defaults first: a session from an older server may lack `recap` (R32) → shown as on, like the server's default.
  protected readonly prefs = signal<NotifyPrefs>({ ...DEFAULT_PREFS, ...this.auth.userMe()?.user.notify });
  /** Turn on / off / test in progress. */
  protected readonly busy = signal<'enable' | 'disable' | 'test' | null>(null);
  protected readonly savingPrefs = signal(false);
  /** R77 AC7: only owners approve join requests, so only they see that switch. */
  protected readonly isOwner = this.auth.isOwner;

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(NotificationsDialog, { ariaLabel: 'Notifications' });
    else
      dialog.open(NotificationsDialog, {
        width: '460px',
        maxWidth: 'calc(100vw - 32px)',
        ariaLabelledBy: 'notifications-title',
        autoFocus: 'dialog',
      });
  }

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

  constructor() {
    this.push.prefetchKey(); // so "Turn on" reaches the browser prompt without waiting (iPhone gesture rule)
  }

  /** The device switch. Afterwards it shows the real state (the prompt may be dismissed, or turning off may fail). */
  protected async setDevice(event: MatSlideToggleChange): Promise<void> {
    if (event.checked) await this.turnOn();
    else await this.turnOff();
    event.source.checked = this.state() === 'on';
  }

  /** R56 AC3: off clears the badge at once (AppBadgeService follows the setting). */
  protected setAppBadge(appBadge: boolean): void {
    this.settingsService.update({ appBadge });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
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

  protected setUpcoming(upcoming: boolean): void {
    this.savePrefs({ ...this.prefs(), upcoming });
  }

  protected setDaysBefore(daysBefore: NotifyDaysBefore): void {
    this.savePrefs({ ...this.prefs(), daysBefore });
  }

  protected setBudget(budget: boolean): void {
    this.savePrefs({ ...this.prefs(), budget });
  }

  protected setRecap(recap: boolean): void {
    this.savePrefs({ ...this.prefs(), recap });
  }

  protected setJoin(join: boolean): void {
    this.savePrefs({ ...this.prefs(), join });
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
