import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared-module';

import { ChangeDetails } from './change-details/change-details';
import { ChangesPage } from './changes-page/changes-page';

const routes: Routes = [{ path: '', component: ChangesPage }];

/** Lazy-loaded feature (v19.6, R104, design §63.2). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [ChangesPage, ChangeDetails],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class ChangesModule {}
