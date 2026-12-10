import { Injector } from '@angular/core';
import { Observable } from 'rxjs';
import { Expense } from '../../models';
import { AddExpenseFlow } from './add-expense-flow.service';

/**
 * Entry point for the phone bar's centre Add button (v5, design §13.3).
 *
 * The bottom nav lives in CoreModule (main bundle). It loads THIS file with a dynamic import() on tap, so the
 * expense form, salary dialog and their Material modules stay in the lazy chunk instead of the first page load.
 * Same salary-first flow as every other Add (R17 AC3); the form announces the new expense via ExpenseEventsService.
 */
export function openAddExpense(injector: Injector): Observable<Expense | undefined> {
  return injector.get(AddExpenseFlow).open();
}
