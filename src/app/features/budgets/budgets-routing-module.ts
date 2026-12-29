import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { BudgetsPage } from './budgets-page/budgets-page';
import { TripPage } from './trip-page/trip-page';

const routes: Routes = [
  { path: '', component: BudgetsPage },
  { path: 'trips/:id', component: TripPage }, // v22.0 (R114 AC10)
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class BudgetsRoutingModule {}
