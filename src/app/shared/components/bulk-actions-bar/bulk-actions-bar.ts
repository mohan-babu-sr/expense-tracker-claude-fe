import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { PAYMENT_METHODS } from '../../constants';
import { PaymentMethod } from '../../models';

/**
 * Select many — the actions bar (v14.3, R58 AC3, design §25.11): "3 selected · ₹1,250" and Change category /
 * payment method / date, Delete, ✕ to stop selecting. Above the table on the laptop; fixed at the bottom on phone /
 * tablet (`floating`). Purely presentational: the page does the work.
 */
@Component({
  selector: 'app-bulk-actions-bar',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bulk-actions-bar.html',
  styleUrl: './bulk-actions-bar.scss',
  host: { '[class.floating]': 'floating()' },
})
export class BulkActionsBar {
  readonly count = input.required<number>();
  readonly total = input.required<number>();
  /** Phone / tablet: fixed at the bottom of the screen, icons over short labels. */
  readonly floating = input(false);
  readonly busy = input(false);

  /** The Category button (the picker opens next to it on the laptop). */
  readonly changeCategory = output<ElementRef<HTMLElement>>();
  readonly changePayment = output<PaymentMethod | null>();
  readonly changeDate = output<void>();
  readonly delete = output<void>();
  readonly clear = output<void>();

  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly categoryButton = viewChild.required('category', { read: ElementRef<HTMLElement> });
}
