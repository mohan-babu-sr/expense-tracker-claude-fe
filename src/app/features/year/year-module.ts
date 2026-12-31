import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { MonthBarsModule } from '../../shared/month-bars/month-bars-module';
import { SharedModule } from '../../shared/shared-module';
import { YearPage } from './year-page/year-page';

/** The Year page (v25.0, R121, design §80.3), loaded when it is opened. */
@NgModule({
  declarations: [YearPage],
  imports: [SharedModule, MonthBarsModule, RouterModule.forChild([{ path: '', component: YearPage }])],
})
export class YearModule {}
