import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ExpensesPage } from './expenses-page/expenses-page';
import { AddSeveralPage } from './add-several/add-several-page/add-several-page';
import { unsavedRowsGuard } from './add-several/unsaved-rows.guard';

const routes: Routes = [
  // R55 (v14.2): many rows at once. The guard asks before leaving with unsaved rows.
  { path: 'add-several', component: AddSeveralPage, canDeactivate: [unsavedRowsGuard], title: 'Add several · Expense Tracker' },
  { path: '', component: ExpensesPage },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ExpensesRoutingModule {}
