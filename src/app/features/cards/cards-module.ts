import { NgModule } from '@angular/core';
import { RouterModule, Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { SharedModule } from '../../shared/shared-module';
import { BillAmountSheet } from './bill-amount-sheet/bill-amount-sheet';
import { BillPage } from './bill-page/bill-page';
import { CardForm } from './card-form/card-form';
import { CardView } from './card-view/card-view';
import { CardsPage } from './cards-page/cards-page';
import { OwnColour } from './own-colour/own-colour';
import { RemoveCardSheet } from './remove-card-sheet/remove-card-sheet';
import { RemovedCardsPage } from './removed-cards-page/removed-cards-page';

/** `/cards` and `/cards/:id` are one page: beside each other on a laptop, and choosing another card keeps the list as it is. */
export function listOrCard(segments: UrlSegment[]): UrlMatchResult | null {
  return segments.length > 1 ? null : { consumed: segments, posParams: segments.length ? { id: segments[0] } : {} };
}

const routes: Routes = [
  { path: 'removed', component: RemovedCardsPage },
  { path: ':id/bills/:billId', component: BillPage },
  { matcher: listOrCard, component: CardsPage },
];

/** Credit cards (v26.0, R122, design §81.6). Imports only SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [CardsPage, CardView, BillPage, RemovedCardsPage, CardForm, OwnColour, BillAmountSheet, RemoveCardSheet],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class CardsModule {}
