import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { InsightsToday } from './insights-today/insights-today';
import { ClearNotificationsSheet } from './clear-notifications-sheet/clear-notifications-sheet';
import { NotificationFilters } from './notification-filters/notification-filters';
import { NotificationRows } from './notification-rows/notification-rows';
import { NotificationsPage } from './notifications-page/notifications-page';
import { NotificationsPanel } from './notifications-panel/notifications-panel';
import { NotificationsRoutingModule } from './notifications-routing-module';

/** Lazy-loaded feature (v17.9, R84, design §44.4). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [NotificationsPage, NotificationsPanel, NotificationFilters, NotificationRows, InsightsToday, ClearNotificationsSheet],
  imports: [SharedModule, NotificationsRoutingModule],
})
export class NotificationsModule {}
