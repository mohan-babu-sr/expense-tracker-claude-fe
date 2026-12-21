import { Component, Injector, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { AdminBadgeService } from '../../services/admin-badge.service';
import { GroupService } from '../../services/group.service';
import { ADMIN_NAV_ITEMS, BOTTOM_NAV_ITEMS, NavItem } from '../nav-items';

/**
 * Phone navigation (R10, v5 R21 AC3, design §13.3): a floating rounded bar. v16.3 (R68 AC1): Home · Expenses · (+) ·
 * Plan · More. The centre (+) is the phone's only "Add expense" (it replaced the FAB) and works from every page;
 * More opens the More sheet (it replaced the ☰ drawer).
 */
@Component({
  selector: 'app-bottom-nav',
  standalone: false,
  templateUrl: './bottom-nav.html',
  styleUrl: './bottom-nav.scss',
})
export class BottomNav {
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);

  /** R46 AC1: slid out of view while the page scrolls down (the shell decides). */
  readonly hidden = input(false);
  /** Keyboard focus reached the hidden bar → the shell shows it again. */
  readonly reveal = output<void>();

  protected readonly isUser = computed(() => this.auth.me()?.kind === 'user');
  protected readonly userItems = BOTTOM_NAV_ITEMS;
  protected readonly adminItems = ADMIN_NAV_ITEMS;
  /** True while the dialog code downloads (first tap only) — stops a double tap opening two forms. */
  protected readonly opening = signal(false);
  /** Join requests waiting (R13 AC7) — shown on More and on its Settings row. */
  protected readonly pendingCount = inject(GroupService).pendingCount;
  private readonly badges = inject(AdminBadgeService);

  /** The admin's unread feedback (v17.7 R82 AC8) / unseen Activity problems (v17.8 R83 AC9) on its tab; 0 = no badge. */
  protected badgeCount(item: NavItem): number {
    return item.badge === 'feedback' ? this.badges.feedbackUnread() : item.badge === 'activity' ? this.badges.activityUnseen() : 0;
  }
  private moreOpen = false;

  /**
   * Loaded on first tap with import(): the expense form + its Material modules live in the lazy SharedModule chunk,
   * so they don't grow the first page load. Salary-first flow as everywhere else (R17 AC3); the page you are on
   * refreshes through ExpenseEventsService.
   */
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

  /** v16.3 (design §31.10): the sheet + MatBottomSheet load on the first tap, like Add. A second tap is ignored. */
  protected async more(): Promise<void> {
    if (this.moreOpen) return;
    this.moreOpen = true;
    try {
      const { openMoreSheet } = await import('../more-sheet/open-more-sheet');
      openMoreSheet(this.injector)
        .afterDismissed()
        .subscribe(() => (this.moreOpen = false));
    } catch (err) {
      this.moreOpen = false;
      throw err;
    }
  }
}
