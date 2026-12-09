import { Component, inject } from '@angular/core';
import { LayoutService } from '../../../core/services/layout.service';
import { AddExpenseFlow } from '../expense-form-dialog/add-expense-flow.service';

/**
 * Laptop "Add expense" button for <app-page-header> (R10 AC3). v5: renders nothing on the phone — the bottom bar's
 * centre Add button takes over there (design §13.3). Pages refresh through ExpenseEventsService, which the
 * expense form notifies after every new expense, so this button no longer emits anything.
 */
@Component({
  selector: 'app-add-expense-button',
  standalone: false,
  templateUrl: './add-expense-button.html',
  styleUrl: './add-expense-button.scss',
})
export class AddExpenseButton {
  protected readonly isMobile = inject(LayoutService).isMobile;
  private readonly addFlow = inject(AddExpenseFlow);

  /** Salary first (R17 AC3) — AddExpenseFlow adds the salary section when it's missing. */
  protected open(): void {
    this.addFlow.open().subscribe();
  }
}
