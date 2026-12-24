import { Component, inject } from '@angular/core';
import { NotificationFeed } from '../notification-feed';

/** All · Unread · Payments · Budgets · Group (R84 AC3): the page and the side panel (v18.9, §56). */
@Component({
  selector: 'app-notification-filters',
  standalone: false,
  templateUrl: './notification-filters.html',
  styleUrl: './notification-filters.scss',
})
export class NotificationFilters {
  protected readonly feed = inject(NotificationFeed);
}
