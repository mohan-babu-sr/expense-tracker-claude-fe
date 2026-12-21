import { Component, Injector, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { AdminBadgeService } from '../../services/admin-badge.service';
import { GroupService } from '../../services/group.service';
import { CATEGORIES_ITEM, NavItem, SETTINGS_ITEM, navItemsFor } from '../nav-items';

/**
 * v14.0 (R45 AC1, design §25.1): Material 3 navigation rail for tablets and small laptops (600–1239px).
 * Add at the top (group members only — same salary-first flow as the phone's centre button), then every page
 * with its icon and a short label, the secondary pages (Categories, Settings) below a divider. Settings carries the
 * join-request badge (R13 AC7) that the phone shows on ☰.
 */
@Component({
  selector: 'app-nav-rail',
  standalone: false,
  templateUrl: './nav-rail.html',
  styleUrl: './nav-rail.scss',
})
export class NavRail {
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);

  protected readonly isUser = computed(() => this.auth.me()?.kind === 'user');
  protected readonly items = computed(() => navItemsFor(this.auth.me()?.kind));
  protected readonly secondary = computed<readonly NavItem[]>(() =>
    this.isUser() ? [CATEGORIES_ITEM, SETTINGS_ITEM] : [SETTINGS_ITEM],
  );
  protected readonly settingsPath = SETTINGS_ITEM.path;
  protected readonly pendingCount = inject(GroupService).pendingCount;
  private readonly badges = inject(AdminBadgeService);

  /** The admin's unread feedback (v17.7 R82 AC8) / unseen Activity problems (v17.8 R83 AC9) on its tab; 0 = no badge. */
  protected badgeCount(item: NavItem): number {
    return item.badge === 'feedback' ? this.badges.feedbackUnread() : item.badge === 'activity' ? this.badges.activityUnseen() : 0;
  }
  /** True while the form's code downloads (first tap only) — stops a double tap opening two forms. */
  protected readonly opening = signal(false);

  /** Same lazy import as the phone bar's Add (keeps the form out of the first page load). */
  protected async add(): Promise<void> {
    if (this.opening()) return;
    this.opening.set(true);
    try {
      const { openAddExpense } = await import('../../../shared/components/expense-form-dialog/open-add-expense');
      openAddExpense(this.injector).subscribe();
    } finally {
      this.opening.set(false);
    }
  }
}
