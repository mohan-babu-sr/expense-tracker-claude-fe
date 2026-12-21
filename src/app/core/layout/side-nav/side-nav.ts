import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { AdminBadgeService } from '../../services/admin-badge.service';
import { GroupService } from '../../services/group.service';
import { CATEGORIES_ITEM, NavItem, SETTINGS_ITEM, navItemsFor } from '../nav-items';
import { memberColorIndex, memberColorKey } from '../../../shared/utils/member-color';

/** Laptop navigation list (R10). Active page highlighted via routerLinkActive. v16.8 (R73 AC1): "you" card at the foot. */
@Component({
  selector: 'app-side-nav',
  standalone: false,
  templateUrl: './side-nav.html',
  styleUrl: './side-nav.scss',
})
export class SideNav {
  private readonly auth = inject(AuthService);
  protected readonly items = computed(() => navItemsFor(this.auth.me()?.kind));
  protected readonly settings = SETTINGS_ITEM;
  protected readonly categories = CATEGORIES_ITEM;
  protected readonly isUser = computed(() => this.auth.me()?.kind === 'user');
  private readonly group = inject(GroupService);
  protected readonly pendingCount = this.group.pendingCount;
  private readonly badges = inject(AdminBadgeService);

  /** The admin's unread feedback (v17.7 R82 AC8) / unseen Activity problems (v17.8 R83 AC9) on its tab; 0 = no badge. */
  protected badgeCount(item: NavItem): number {
    return item.badge === 'feedback' ? this.badges.feedbackUnread() : item.badge === 'activity' ? this.badges.activityUnseen() : 0;
  }

  /** R73 AC1: the "you" card — "Asha" / "QA Family · Owner"; the admin: their username / "Admin". */
  protected readonly who = computed(() => {
    const me = this.auth.me();
    if (!me) return null;
    if (me.kind === 'admin') {
      return { name: me.username, line: 'Admin', initial: me.username.charAt(0).toUpperCase(), query: null, bg: null, fg: null };
    }
    const u = this.auth.userMe();
    if (!u) return null;
    const role = u.user.role === 'owner' ? 'Owner' : 'Member';
    const key = memberColorKey(memberColorIndex(u.user.id, this.group.members().map((m) => m.id)));
    return {
      name: u.user.name,
      line: u.group ? `${u.group.name} · ${role}` : role,
      initial: u.user.name.trim().charAt(0).toUpperCase(),
      query: { tab: 'profile' },
      bg: `var(--member-${key})`, // R74 AC16: my member colour, as on the hub (R41 AC1)
      fg: `var(--on-member-${key})`,
    };
  });
}
