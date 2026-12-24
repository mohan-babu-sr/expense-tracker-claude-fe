import { Component, inject } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { NotificationFeed } from '../notification-feed';

/** The bell on tablet and laptop (v18.9, R97, design §56): the list over the page you are on. */
@Component({
  selector: 'app-notifications-panel',
  standalone: false,
  templateUrl: './notifications-panel.html',
  styleUrl: './notifications-panel.scss',
  providers: [NotificationFeed],
})
export class NotificationsPanel {
  protected readonly feed = inject(NotificationFeed);
  private readonly ref = inject<MatDialogRef<NotificationsPanel>>(MatDialogRef);

  protected close(): void {
    this.ref.close();
  }
}
