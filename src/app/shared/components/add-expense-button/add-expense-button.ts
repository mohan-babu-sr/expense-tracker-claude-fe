import { Component, computed, inject } from '@angular/core';
import { LaptopKeys } from '../../../core/services/laptop-keys.service';
import { LayoutService } from '../../../core/services/layout.service';
import { AddExpenseFlow } from '../expense-form-dialog/add-expense-flow.service';

/**
 * Laptop "Add expense" button for <app-page-header> (R10 AC3). v5: renders nothing on the phone — the bottom bar's
 * centre Add button takes over there (design §13.3). v14.0 (R45): nor with the tablet rail, which has Add on top —
 * only the full side nav (≥ 1240px) has no Add of its own. Pages refresh through ExpenseEventsService, which the
 * expense form notifies after every new expense, so this button no longer emits anything.
 */
@Component({
  selector: 'app-add-expense-button',
  standalone: false,
  templateUrl: './add-expense-button.html',
  styleUrl: './add-expense-button.scss',
})
export class AddExpenseButton {
  private readonly layout = inject(LayoutService);
  protected readonly showButton = computed(() => this.layout.navMode() === 'side');
  /** v24.1 (R120 AC17) */
  protected readonly keys = inject(LaptopKeys).on;
  private readonly addFlow = inject(AddExpenseFlow);

  /** Salary first (R17 AC3) — AddExpenseFlow adds the salary section when it's missing. */
  protected open(): void {
    this.addFlow.open().subscribe();
  }
}
