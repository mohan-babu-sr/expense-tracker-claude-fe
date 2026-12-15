import { NgModule } from '@angular/core';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Filler,
  Legend,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { SharedModule } from '../../shared/shared-module';

import { CategoryChart } from './category-chart/category-chart';
import { DashboardPage } from './dashboard-page/dashboard-page';
import { DashboardRoutingModule } from './dashboard-routing-module';
import { SummaryCards } from './summary-cards/summary-cards';
import { TrendChart } from './trend-chart/trend-chart';
import { MyBalanceCard } from './my-balance-card/my-balance-card';
import { ComingUpCard } from './coming-up-card/coming-up-card';
import { MonthRecapCard } from './month-recap-card/month-recap-card';
import { MonthRecapDialog } from './month-recap-dialog/month-recap-dialog';
import { SpendCalendar } from './spend-calendar/spend-calendar';
import { CustomiseDialog } from './customise-dialog/customise-dialog';
import { InsightsCard } from './insights-card/insights-card';
import { RunningTotalCard } from './running-total-card/running-total-card';
import { SetupCard } from './setup-card/setup-card';
import { FirstRunSheet } from './first-run-sheet/first-run-sheet';

/**
 * Lazy-loaded dashboard feature (design §4/§5, R7, R8 AC4).
 * The one exception to "features import only SharedModule": charts are imported and provided HERE,
 * so Chart.js (~125 kB) downloads only when the dashboard is opened. Only the parts the doughnut
 * and bar charts need are registered — Chart.js tree-shakes the rest.
 */
@NgModule({
  declarations: [
    DashboardPage,
    SummaryCards,
    CategoryChart,
    TrendChart,
    MyBalanceCard,
    ComingUpCard,
    MonthRecapCard,
    MonthRecapDialog, // v16.3 (R68 AC4)
    SpendCalendar,
    CustomiseDialog,
    InsightsCard,
    RunningTotalCard,
    SetupCard,
    FirstRunSheet, // v16.2 (R67 AC1)
  ],
  imports: [SharedModule, DashboardRoutingModule, BaseChartDirective],
  providers: [
    provideCharts({
      registerables: [
        DoughnutController,
        ArcElement,
        BarController,
        BarElement,
        CategoryScale,
        LinearScale,
        Legend,
        Tooltip,
        // v14.1 (R50): the running-total line chart
        LineController,
        LineElement,
        PointElement,
        Filler,
      ],
    }),
  ],
})
export class DashboardModule {}
