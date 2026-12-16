import { Component, computed, inject } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { AuthService } from '../../../../core/services/auth.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { PushService } from '../../../../core/services/push.service';
import { NotificationsDialog } from '../../notifications-dialog/notifications-dialog';
import { SAFE_TO_SPEND_OPTIONS, SafeToSpendDialog } from '../../safe-to-spend-dialog/safe-to-spend-dialog';

/**
 * Settings › Money & alerts (R74 AC1, AC9; design §34.2) — active members only. T284: Safe to spend (R43 AC2),
 * Notifications (R28 AC1); v16.9 T288: both open as bottom sheets on the phone (dialogs elsewhere), and the app-icon
 * count (R56 AC3) lives in Notifications.
 */
@Component({
  selector: 'app-money-section',
  standalone: false,
  templateUrl: './money-section.html',
  styleUrls: ['../../settings-list.scss', './money-section.scss'],
})
export class MoneySection {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);
  private readonly push = inject(PushService);

  protected readonly userMe = this.auth.userMe;
  protected readonly safeToSpendLabel = computed(
    () => SAFE_TO_SPEND_OPTIONS.find((o) => o.value === this.auth.safeToSpend())?.short ?? '',
  );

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

  protected openSafeToSpend(): void {
    SafeToSpendDialog.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }

  protected openNotifications(): void {
    NotificationsDialog.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }
}
