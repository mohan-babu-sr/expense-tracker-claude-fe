import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, LOCALE_ID, output, untracked } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { LabelService } from '../../../core/services/label.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { Expense } from '../../models';
import { PaymentMethodLabelPipe } from '../../pipes/payment-method-label.pipe';
import { cardName } from '../../utils/card-text';
import { fullPrice } from '../../utils/refund';
import { payerName } from '../../utils/former-member';

/**
 * One expense as a card row (R2 AC1/AC2 mobile list, R7 AC4 dashboard "recent"):
 *
 *   [avatar]  Swiggy                      ₹250.00
 *             Asha · Food · UPI · 6 Nov · Lunch  ⋮
 *
 * Title = merchant, else note, else category name. Tapping the row emits `edit`;
 * the ⋮ menu (when `showActions`) offers Edit / Delete.
 * R23: someone else's expense has no Edit/Delete — its ⋮ offers View + Add again, and tapping opens it read-only.
 * v11 (R41 AC1, AC3): a small payer avatar on the category badge (instead of the old lock icon).
 */
@Component({
  selector: 'app-expense-list-item',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './expense-list-item.html',
  styleUrl: './expense-list-item.scss',
})
export class ExpenseListItem {
  readonly expense = input.required<Expense>();
  /** Hide the date when the list is already grouped by date. */
  readonly showDate = input(true);
  readonly showActions = input(true);
  /**
   * v17.1 (R76 AC3, design §36.1): the calm phone row — line 2 is only "You · Food" (owner 2026-12-16: payment,
   * date and note show in the opened expense), the payer is a 20 px initial badge, rows ≥ 58 px.
   */
  readonly compact = input(false);
  /** v23.3 (R118 AC7): Home's compact rows also say the day ("You · Food · Today") and leave the payer badge out. */
  readonly day = input('');
  /** R58 (v14.3): the list is in selection mode — a tap selects instead of opening. */
  readonly selecting = input(false);
  readonly selected = input(false);

  readonly edit = output<Expense>();
  readonly delete = output<Expense>();
  /** R33 AC4: copy as a new expense of mine, dated today. */
  readonly addAgain = output<Expense>();
  /** R58 AC1: long-press, the ⋮ menu's "Select", or a tap while selecting. */
  readonly toggleSelect = output<Expense>();

  private readonly auth = inject(AuthService);
  /** R23: only the member it belongs to may change it (or the owner, for a former member's — R23 AC5 v13.4). */
  protected readonly mine = computed(() => this.auth.isMine(this.expense()));
  protected readonly editable = computed(() => this.auth.canChange(this.expense()));
  protected readonly lockText = computed(() => this.auth.lockText(this.expense()));
  /** v17.5 (R80 AC2): a deleted account → "Former member" (the avatar turns into a neutral person icon). */
  protected readonly ownerName = computed(() => payerName(this.expense().user));
  /** v11: the payer avatar only means something when the group has 2+ members. */
  private readonly group = inject(GroupService);
  protected readonly showPayer = computed(() => !this.day() && this.group.members().length > 1);
  /** R42 AC5 (v12): listed, but left out of totals → muted row + "Not counted" chip. */
  protected readonly notCounted = computed(() => this.group.isExcluded(this.expense().categoryId));
  /** R35 AC2: swipe left = Delete, right = Edit — phone, own expenses, rows with actions only. */
  private readonly isMobile = inject(LayoutService).isMobile;
  /** R58 AC1: no swiping while selecting. */
  protected readonly canSwipe = computed(() => this.showActions() && this.editable() && this.isMobile() && !this.selecting());

  private readonly labelService = inject(LabelService);
  protected readonly labels = computed(() => this.labelService.of(this.expense().labelIds).map((l) => l.name).join(', '));

  constructor() {
    effect(() => {
      const ids = this.expense().labelIds;
      if (ids?.length) untracked(() => this.labelService.ensure(ids));
    });
  }

  protected readonly fullPrice = fullPrice;

  protected onTap(): void {
    if (this.selecting()) this.toggleSelect.emit(this.expense());
    else this.edit.emit(this.expense());
  }

  protected readonly title = computed(() => {
    const e = this.expense();
    return e.merchant || e.note || e.category?.name || 'Expense';
  });

  /**
   * Subtitle parts (user · category · payment · date · note), empty ones dropped so no stray "·".
   * User first (R12 AC3): the line truncates on phones, and the category is already shown by the avatar.
   */
  protected readonly meta = computed(() => {
    const e = this.expense();
    const who = this.mine() ? 'You' : payerName(e.user); // R1 AC6 v13.4: same as the laptop table
    if (this.compact()) return [who, e.category?.name, this.day()].filter(Boolean).join(' · ');
    return [
      who,
      e.category?.name,
      e.card ? cardName(e.card) : e.paymentMethod ? this.paymentLabel.transform(e.paymentMethod) : null,
      this.showDate() ? this.datePipe.transform(e.date, 'd MMM') : null,
      e.merchant && e.note ? e.note : null, // note only if it isn't already the title
    ]
      .filter(Boolean)
      .join(' · ');
  });

  private readonly paymentLabel = new PaymentMethodLabelPipe();
  private readonly datePipe = new DatePipe(inject(LOCALE_ID));
}
