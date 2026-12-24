import { Component, inject, input, output } from '@angular/core';
import { AppNotification } from '../../../shared/models';
import { NotificationFeed } from '../notification-feed';

/**
 * The rows by day, Load more and "Nothing yet" (R84 AC3–AC5): the page and the side panel (v18.9, §56). One column on every
 * size: a feed of short messages reads better than a table. Content inside the tag is shown between the rows and the hint.
 */
@Component({
  selector: 'app-notification-rows',
  standalone: false,
  templateUrl: './notification-rows.html',
  styleUrl: './notification-rows.scss',
  host: { '[class.compact]': 'compact()' },
})
export class NotificationRows {
  protected readonly feed = inject(NotificationFeed);
  /** The side panel's sizes. */
  readonly compact = input(false);
  /** Another page is opening from here: the side panel closes. */
  readonly opened = output<void>();

  protected open(item: AppNotification, event: MouseEvent): void {
    this.feed.open(item);
    if (event.ctrlKey || event.metaKey || event.shiftKey) return; // with a key it opens in a new tab
    this.feed.refreshIfOpen(item);
    this.opened.emit();
  }

  protected turnOn(): void {
    this.feed.turnOn();
    this.opened.emit();
  }
}
