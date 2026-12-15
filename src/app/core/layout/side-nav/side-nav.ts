import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { GroupService } from '../../services/group.service';
import { CATEGORIES_ITEM, SETTINGS_ITEM, navItemsFor } from '../nav-items';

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
  protected readonly pendingCount = inject(GroupService).pendingCount;

  /** R73 AC1: the "you" card — "Asha" / "QA Family · Owner"; the admin: their username / "Admin". */
  protected readonly who = computed(() => {
    const me = this.auth.me();
    if (!me) return null;
    if (me.kind === 'admin') return { name: me.username, line: 'Admin', initial: me.username.charAt(0).toUpperCase(), query: null };
    const u = this.auth.userMe();
    if (!u) return null;
    const role = u.user.role === 'owner' ? 'Owner' : 'Member';
    return {
      name: u.user.name,
      line: u.group ? `${u.group.name} · ${role}` : role,
      initial: u.user.name.trim().charAt(0).toUpperCase(),
      query: { tab: 'profile' },
    };
  });
}
