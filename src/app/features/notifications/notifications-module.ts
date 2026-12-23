import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { ClearNotificationsSheet } from './clear-notifications-sheet/clear-notifications-sheet';
import { NotificationsPage } from './notifications-page/notifications-page';
import { NotificationsRoutingModule } from './notifications-routing-module';

/** Lazy-loaded feature (v17.9, R84, design §44.4). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [NotificationsPage, ClearNotificationsSheet],
  imports: [SharedModule, NotificationsRoutingModule],
})
export class NotificationsModule {}
