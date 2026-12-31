import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { catchError, of } from 'rxjs';
import { quietContext } from '../../interceptors/http-context.tokens';
import { CardService } from '../../services/card.service';
import { inrExact } from '../../../shared/utils/money';
import { AuthService } from '../../services/auth.service';
import { GroupService } from '../../services/group.service';
import { NotificationService } from '../../services/notification.service';
import { SettingsService } from '../../services/settings.service';
import { SignOutService } from '../../services/sign-out.service';
import { APP_VERSION } from '../../app-version';
import { memberColorIndex, memberColorKey } from '../../../shared/utils/member-color';
import { CARDS_ITEM, CATEGORIES_ITEM, NavItem, PLAN_ITEM, SETTINGS_ITEM, UPCOMING_ITEM } from '../nav-items';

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
  private readonly signOuts = inject(SignOutService);
  private readonly settings = inject(SettingsService);
  private readonly notify = inject(NotificationService);
  private readonly group = inject(GroupService);

  protected readonly userMe = this.auth.userMe;
  protected readonly hidden = this.settings.amountsHidden;
  /** v16.7 (R72 AC5): the phone has no top bar now, so the logo + version live at the foot of this sheet. */
  protected readonly version = APP_VERSION;

  /** "Sharma Home · Owner" under my name (same order as the hub and the side nav); my avatar in my member colour. */
  protected readonly who = computed(() => {
    const me = this.userMe();
    if (!me) return null;
    const role = me.user.role === 'owner' ? 'Owner' : 'Member';
    const key = memberColorKey(memberColorIndex(me.user.id, this.group.members().map((m) => m.id)));
    return {
      name: me.user.name,
      line: me.group ? `${me.group.name} · ${role}` : role,
      initial: me.user.name.trim().charAt(0).toUpperCase(),
      bg: `var(--member-${key})`, // R74 AC16 (R41 AC1)
      fg: `var(--on-member-${key})`,
    };
  });

  /** v26.0 (R122, design §81.6): asked when the sheet opens; without an answer the row says what it is. */
  private readonly due = toSignal(this.auth.userMe()?.group ? inject(CardService).due(quietContext()).pipe(catchError(() => of([]))) : of([]), { initialValue: [] });
  private readonly toPay = computed(() => {
    const left = this.due().reduce((sum, c) => sum + c.left, 0);
    return left > 0 ? `${inrExact(left)} to pay` : 'Credit cards and their bills';
  });

  protected readonly rows = computed<readonly MoreRow[]>(() =>
    this.userMe()
      ? [
          { ...UPCOMING_ITEM, sub: 'Bills and payments due' },
          { ...CARDS_ITEM, sub: this.toPay() },
          { ...PLAN_ITEM, sub: 'Salary, regular payments, savings' },
          { ...CATEGORIES_ITEM, sub: 'Names, icons and colours' },
          { ...SETTINGS_ITEM, sub: 'Profile, alerts, appearance' },
        ]
      : [{ ...SETTINGS_ITEM, sub: 'Password and appearance' }],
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
    this.signOuts.signOut();
  }
}
