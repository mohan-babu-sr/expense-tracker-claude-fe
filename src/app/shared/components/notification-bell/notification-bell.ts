import { ChangeDetectionStrategy, Component, Injector, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LayoutService } from '../../../core/services/layout.service';
import { InsightsService } from '../../../core/services/insights.service';
import { NotificationInboxService } from '../../../core/services/notification-inbox.service';

/**
 * v17.9 (R84 AC2, design §44.4): the bell at the right of every member page's title row, with the number of unread
 * notifications. Phone: it opens the Notifications page and is shown selected there. Tablet and laptop: the side panel over
 * the page you are on (v18.9, R97, design §56). Nothing for the admin.
 * `app-page-header` has it already; only pages with their own title row (Settings) add it themselves.
 */
@Component({
  selector: 'app-notification-bell',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notification-bell.html',
  styleUrl: './notification-bell.scss',
})
export class NotificationBell {
  private readonly inbox = inject(NotificationInboxService);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  protected readonly isPhone = inject(LayoutService).isPhone;
  /** Each page has its own bell, so this never changes. */
  protected readonly onPage = this.router.url.split('?')[0] === '/notifications';
  private opening = false;
  protected readonly available = this.inbox.available;
  /** Notifications not read and insights not seen yet (R118 AC8). */
  private readonly insights = inject(InsightsService);
  protected readonly unread = computed(() => this.inbox.unread() + this.insights.fresh());
  protected readonly count = computed(() => (this.unread() > 99 ? '99+' : `${this.unread()}`));
  protected readonly label = computed(() => (this.unread() ? `Notifications, ${this.unread()} new` : 'Notifications'));

  protected async openPanel(): Promise<void> {
    if (this.opening) return; // a double click while the code loads
    this.opening = true;
    try {
      const { openNotificationsPanel } = await import('../../../features/notifications/open-notifications-panel');
      openNotificationsPanel(this.injector);
    } catch {
      void this.router.navigateByUrl('/notifications'); // the code couldn't be loaded: the page (or its error) instead
    } finally {
      this.opening = false;
    }
  }
}
