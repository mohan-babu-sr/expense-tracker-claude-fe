import { Component, computed, inject } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { GroupService } from '../../services/group.service';
import { NotificationService } from '../../services/notification.service';
import { SettingsService } from '../../services/settings.service';
import { APP_VERSION } from '../../app-version';
import { BUDGETS_ITEM, CATEGORIES_ITEM, NavItem, SETTINGS_ITEM, UPCOMING_ITEM } from '../nav-items';

interface MoreRow extends NavItem {
  sub: string;
}

/**
 * v16.3 — the phone bar's More sheet (R68 AC1, AC3, design §31.10): who I am, the pages that are not on the bar,
 * Hide / Show amounts and Sign out. The admin gets Settings and Sign out. Replaces the ☰ drawer.
 */
@Component({
  selector: 'app-more-sheet',
  standalone: false,
  templateUrl: './more-sheet.html',
  styleUrl: './more-sheet.scss',
})
export class MoreSheet {
  private readonly ref = inject(MatBottomSheetRef<MoreSheet>);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly settings = inject(SettingsService);
  private readonly notify = inject(NotificationService);
  protected readonly pendingCount = inject(GroupService).pendingCount;

  protected readonly userMe = this.auth.userMe;
  protected readonly hidden = this.settings.amountsHidden;
  protected readonly settingsPath = SETTINGS_ITEM.path;
  /** v16.7 (R72 AC5): the phone has no top bar now, so the logo + version live at the foot of this sheet. */
  protected readonly version = APP_VERSION;

  /** "Owner · Sharma Home" under my name. */
  protected readonly who = computed(() => {
    const me = this.userMe();
    if (!me) return null;
    const role = me.user.role === 'owner' ? 'Owner' : 'Member';
    return { name: me.user.name, line: me.group ? `${role} · ${me.group.name}` : role, initial: me.user.name.trim().charAt(0).toUpperCase() };
  });

  protected readonly rows = computed<readonly MoreRow[]>(() =>
    this.userMe()
      ? [
          { ...UPCOMING_ITEM, sub: 'Bills and payments due' },
          { ...BUDGETS_ITEM, sub: 'Limits per person and category' },
          { ...CATEGORIES_ITEM, sub: 'Names, icons and colours' },
          { ...SETTINGS_ITEM, sub: 'Profile, group, app, security' },
        ]
      : [{ ...SETTINGS_ITEM, sub: 'Password and app' }],
  );

  protected close(): void {
    this.ref.dismiss();
  }

  protected togglePrivacy(): void {
    this.settings.toggleAmounts();
    this.notify.success(this.hidden() ? 'Amounts hidden' : 'Amounts shown');
  }

  protected signOut(): void {
    this.ref.dismiss();
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/welcome'));
  }
}
