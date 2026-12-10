import { Component, inject, input, output } from '@angular/core';
import { GroupService } from '../../../../core/services/group.service';
import { PAYMENT_METHODS } from '../../../../shared/constants';
import { Category } from '../../../../shared/models';
import { ExpenseField, expenseErrorMessage } from '../../../../shared/utils/expense-validators';
import { Column, RowGroup, isEmptyRow } from '../add-several-rows';

/**
 * Add several on a laptop / tablet (T208, owner's mock-up): the selected row with every field labelled — Date
 * (Today · Yesterday · 📅), Amount, Shop / Merchant, Category, Payment | Paid by, Note. Edits the page's own row
 * (FormGroup), so the list beside it updates as you type. Cells keep `data-cell="row:column"`: the page's Enter /
 * Ctrl+D / paste handlers (bound on this element) and its focus helper work here as they did in the grid.
 */
@Component({
  selector: 'app-add-several-detail',
  standalone: false,
  templateUrl: './detail-panel.html',
  styleUrl: './detail-panel.scss',
})
export class AddSeveralDetail {
  readonly row = input.required<RowGroup>();
  /** 0-based position in the list. */
  readonly index = input.required<number>();
  readonly total = input.required<number>();
  /** Save all was tried — show every message, touched or not (R55 AC5). */
  readonly tried = input(false);
  readonly categories = input<Category[]>([]);
  readonly recentIds = input<string[]>([]);
  readonly closed = output<void>();

  protected readonly group = inject(GroupService);
  protected readonly paymentMethods = PAYMENT_METHODS;

  /** Same rule as the page: only for a row with something in it, once touched or after Save all. */
  protected message(field: Column): string {
    const row = this.row();
    const control = row.controls[field];
    if (!control.errors || isEmptyRow(row.getRawValue())) return '';
    if (!control.touched && !this.tried()) return '';
    return expenseErrorMessage(field as ExpenseField, control.errors);
  }
}
