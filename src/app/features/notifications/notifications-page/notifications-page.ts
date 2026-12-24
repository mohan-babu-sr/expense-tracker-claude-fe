import { Component, inject } from '@angular/core';
import { NotificationFeed } from '../notification-feed';

/**
 * The Notifications page (v17.9, R84 AC3–AC5, design §44.4; approved design `V18 Design/I1 - Notification history.html`): what the
 * bell opens on the phone, and the address `/notifications` on every size. Tablet and laptop: the side panel (v18.9, R97).
 */
@Component({
  selector: 'app-notifications-page',
  standalone: false,
  templateUrl: './notifications-page.html',
  styleUrl: './notifications-page.scss',
  providers: [NotificationFeed],
})
export class NotificationsPage {
  protected readonly feed = inject(NotificationFeed);
}
