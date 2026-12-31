import { NgModule } from '@angular/core';
import { MonthBars } from './month-bars';

/** The bars of Home's Trend and of the Year page (v25.0, design §80.3). Not in SharedModule: that would put them into every feature. */
@NgModule({ declarations: [MonthBars], exports: [MonthBars] })
export class MonthBarsModule {}
