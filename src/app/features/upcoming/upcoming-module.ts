import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { UpcomingRoutingModule } from './upcoming-routing-module';
import { UpcomingPage } from './upcoming-page/upcoming-page';
import { UpcomingDialog } from './upcoming-dialog/upcoming-dialog';
import { CardDueItem } from './card-due-item/card-due-item';
import { AddedSheet } from './added-sheet/added-sheet';
import { MarkDoneSheet } from './mark-done-sheet/mark-done-sheet';

/** Lazy-loaded feature (design §5, §9.3, R14). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [UpcomingPage, UpcomingDialog, MarkDoneSheet, AddedSheet, CardDueItem],
  imports: [SharedModule, UpcomingRoutingModule],
})
export class UpcomingModule {}
