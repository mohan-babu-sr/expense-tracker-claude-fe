import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { BudgetsRoutingModule } from './budgets-routing-module';
import { BudgetsPage } from './budgets-page/budgets-page';
import { BudgetDialog } from './budget-dialog/budget-dialog';
import { TransferSheet } from './transfer-sheet/transfer-sheet';
import { LimitMonths } from './limit-months/limit-months';
import { TripCard } from './trip-card/trip-card';
import { TripPage } from './trip-page/trip-page';
import { TripsSection } from './trips-section/trips-section';
import { MemberLimitDialog } from './member-limit-dialog/member-limit-dialog';

/** Lazy-loaded feature (design §5). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [BudgetsPage, BudgetDialog, MemberLimitDialog, LimitMonths, TransferSheet, TripCard, TripPage, TripsSection],
  imports: [SharedModule, BudgetsRoutingModule],
})
export class BudgetsModule {}
