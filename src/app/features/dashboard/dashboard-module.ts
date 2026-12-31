import { NgModule } from '@angular/core';
import { MonthBarsModule } from '../../shared/month-bars/month-bars-module';
import { SharedModule } from '../../shared/shared-module';

import { CategoryChart } from './category-chart/category-chart';
import { DashboardPage } from './dashboard-page/dashboard-page';
import { DashboardRoutingModule } from './dashboard-routing-module';
import { SummaryCards } from './summary-cards/summary-cards';
import { MyBalanceCard } from './my-balance-card/my-balance-card';
import { SpendCalendar } from './spend-calendar/spend-calendar';
import { CustomiseDialog } from './customise-dialog/customise-dialog';
import { CalendarSheet } from './calendar-sheet/calendar-sheet';
import { MonthNav } from './month-nav/month-nav';
import { MonthSheet } from './month-sheet/month-sheet';
import { OverStrip } from './over-strip/over-strip';
import { SetupCard } from './setup-card/setup-card';
import { TrendsCard } from './trends-card/trends-card';

/** Lazy-loaded Home (design §4/§5, R7, R118). Its charts are HTML and SVG, so no chart library is loaded (v23.3). */
@NgModule({
  declarations: [
    DashboardPage,
    SummaryCards,
    CategoryChart,
    MyBalanceCard,
    SpendCalendar,
    CustomiseDialog,
    CalendarSheet,
    MonthNav,
    MonthSheet,
    OverStrip,
    SetupCard,
    TrendsCard,
  ],
  imports: [SharedModule, MonthBarsModule, DashboardRoutingModule],
})
export class DashboardModule {}
