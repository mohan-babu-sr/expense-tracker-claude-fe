import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { DashboardPage } from './dashboard-page/dashboard-page';

const routes: Routes = [
  { path: '', component: DashboardPage },
  // v25.0 (R121 AC2): opened from the month sheet and December's recap — not in the menus.
  { path: 'year', title: 'Year · ExpenseTracker', loadChildren: () => import('../year/year-module').then((m) => m.YearModule) },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class DashboardRoutingModule {}
