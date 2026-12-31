import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';
import { MonthRecapWindow } from './month-recap/month-recap';

/** The month recap (v25.0, design §80.5), loaded when it is opened. */
@NgModule({ declarations: [MonthRecapWindow], imports: [SharedModule] })
export class RecapModule {
  static readonly entry = MonthRecapWindow;
}
