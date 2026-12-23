import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NotificationInboxService } from '../../../core/services/notification-inbox.service';

/**
 * v17.9 (R84 AC2, design §44.4): the bell at the right of every member page's title row, with the number of unread
 * notifications; it opens the Notifications page and is shown selected there. Nothing for the admin.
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
  protected readonly available = this.inbox.available;
  protected readonly unread = this.inbox.unread;
  protected readonly count = computed(() => (this.unread() > 99 ? '99+' : `${this.unread()}`));
  protected readonly label = computed(() => (this.unread() ? `Notifications, ${this.unread()} unread` : 'Notifications'));
}
