import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { ExpensesRoutingModule } from './expenses-routing-module';
import { ExpensesPage } from './expenses-page/expenses-page';
import { ExpenseTable } from './expense-table/expense-table';
import { ExpenseCardList } from './expense-card-list/expense-card-list';
import { ExpenseFilters } from './expense-filters/expense-filters';
import { FilterPanel } from './filter-panel/filter-panel';
import { FilterSheet } from './filter-sheet/filter-sheet';
import { ActiveFilterChips } from './active-filter-chips/active-filter-chips';
import { BulkDateDialog } from './bulk-date-dialog/bulk-date-dialog';
import { EditableCell } from './editable-cell/editable-cell';
import { ExpenseDetailPanel } from './expense-detail-panel/expense-detail-panel';
import { AddSeveralPage } from './add-several/add-several-page/add-several-page';
import { RepeatDialog } from './add-several/repeat-dialog/repeat-dialog';
import { BatchSummaryDialog } from './add-several/batch-summary-dialog/batch-summary-dialog';
import { AddSeveralDetail } from './add-several/detail-panel/detail-panel';
import { BatchSalaryDialog } from './add-several/batch-salary-dialog/batch-salary-dialog';
import { BatchDuplicatesDialog } from './add-several/batch-duplicates-dialog/batch-duplicates-dialog';

/** Lazy-loaded feature (design §5). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [
    ExpensesPage,
    ExpenseTable,
    ExpenseCardList,
    ExpenseFilters,
    FilterPanel,
    FilterSheet,
    ActiveFilterChips,
    ExpenseDetailPanel,
    BulkDateDialog,
    EditableCell,
    AddSeveralPage,
    RepeatDialog,
    BatchSummaryDialog,
    AddSeveralDetail,
    BatchSalaryDialog,
    BatchDuplicatesDialog,
  ],
  imports: [SharedModule, ExpensesRoutingModule],
})
export class ExpensesModule {}
