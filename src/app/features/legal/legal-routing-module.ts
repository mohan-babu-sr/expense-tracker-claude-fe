import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { LegalPage } from './legal-page/legal-page';

/** `/terms`, `/privacy` and (v17.7) `/questions` all load this module (app-routing-module); their `doc` data picks the text (design §38.2). */
const routes: Routes = [{ path: '', component: LegalPage }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class LegalRoutingModule {}
