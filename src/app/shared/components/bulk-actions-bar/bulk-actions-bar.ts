import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { CardService } from '../../../core/services/card.service';
import { PAYMENT_METHODS } from '../../constants';
import { ExpenseBulkFields } from '../../models';
import { cardLine } from '../../utils/card-text';

/**
 * Select many — the actions bar (v14.3, R58 AC3, design §25.11): "3 selected · ₹1,250" and Change category /
 * payment method / date, Delete, ✕ to stop selecting. Above the table on the laptop; fixed at the bottom on phone /
 * tablet (`floating`). v18.8 (R95): Export, Select all (phone / tablet), and why the changes are off. Purely presentational: the page does the work.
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
  /** Phone / tablet: "Select all 37" (the laptop has the table's header checkbox); 0 = not shown. */
  readonly selectAll = input(0);
  /** Why only Export works (R95 AC4); '' = everything works. */
  readonly exportOnly = input('');
  readonly canKeepMine = input(false);
  /** v22.0 (R114 AC7): off only when some are on pages not loaded here, or too many. */
  readonly canLabel = input(false);

  /** The Category button (the picker opens next to it on the laptop). */
  readonly changeCategory = output<ElementRef<HTMLElement>>();
  readonly changePayment = output<Pick<ExpenseBulkFields, 'paymentMethod' | 'cardId'>>();
  readonly changeDate = output<void>();
  readonly changeLabels = output<void>();
  readonly delete = output<void>();
  readonly export = output<void>();
  readonly allSelected = output<void>();
  readonly keepMine = output<void>();
  readonly clear = output<void>();

  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly cards = inject(CardService).choices;
  protected readonly line = cardLine;
  protected readonly categoryButton = viewChild.required('category', { read: ElementRef<HTMLElement> });
}
