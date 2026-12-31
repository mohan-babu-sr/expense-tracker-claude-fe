import { Component, computed, input } from '@angular/core';
import { Expense } from '../../models';
import { refundTag } from '../../utils/refund';

/** "Refunded" / "Part refunded" (v26.0, R123 AC2); nothing without a refund. */
@Component({
  selector: 'app-refund-tag',
  standalone: false,
  template: `@if (text(); as t) {<span class="tag"><mat-icon aria-hidden="true">undo</mat-icon>{{ t }}</span>}`,
  styleUrl: './refund-tag.scss',
})
export class RefundTag {
  readonly expense = input.required<Pick<Expense, 'amount' | 'refund'>>();
  protected readonly text = computed(() => refundTag(this.expense()));
}
