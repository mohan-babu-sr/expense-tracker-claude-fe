import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { CardService } from '../../../core/services/card.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { CardBill } from '../../../shared/models';
import { billName } from '../../../shared/utils/card-text';
import { amountOf, amountOrZero } from '../../../shared/utils/expense-validators';
import { inrExact } from '../../../shared/utils/money';

const paise = (n: number) => Math.round(n * 100) / 100;

/** Saved; `add`: this much is to become an expense (fees, interest). */
export interface BillAmountResult {
  add: number;
}

/** What the bank's bill says (v26.0, R122 AC9, design §81.3): the whole bill, in place of the app's sum. */
@Component({
  selector: 'app-bill-amount-sheet',
  standalone: false,
  templateUrl: './bill-amount-sheet.html',
  styleUrl: './bill-amount-sheet.scss',
})
export class BillAmountSheet {
  private readonly cards = inject(CardService);
  private readonly notification = inject(NotificationService);
  protected readonly popup = formPopup<BillAmountResult>();
  private readonly data = popupData<{ cardId: string; bill: CardBill }>();
  protected readonly bill = this.data.bill;
  protected readonly title = billName(this.bill.closesOn);

  /** The app's own sum: the expenses, and what is left from the bill before. */
  private readonly counted = paise(this.bill.spent + this.bill.carry + this.bill.movedLater);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    amount: [String(Math.max(0, this.bill.total)), amountOrZero],
  });
  private readonly value = toSignal(this.form.controls.amount.valueChanges, { initialValue: this.form.value.amount! });
  private readonly amount = computed(() => amountOf(this.value()) ?? 0);

  protected readonly hint = computed(() => (this.bill.opening ? 'to pay when you added the card' : `The app counted ${inrExact(this.counted)}`));
  /** Over 0: on the bank's bill, but not in the app. */
  protected readonly diff = computed(() => (this.bill.opening || !this.value() ? 0 : paise(this.amount() - this.counted)));
  protected readonly diffText = computed(() => inrExact(Math.abs(this.diff())));
  protected readonly add = signal(false);

  static open(forms: FormWindow, cardId: string, bill: CardBill): Observable<BillAmountResult | undefined> {
    return forms.open<BillAmountSheet, { cardId: string; bill: CardBill }, BillAmountResult>(BillAmountSheet, {
      data: { cardId, bill },
      label: 'Correct amount',
    });
  }

  protected error(): string {
    return this.popup.error(this.form.controls.amount, AMOUNT_WORDS);
  }

  protected save(): void {
    if (this.popup.check(this.form)) this.send(this.amount(), this.add() && this.diff() > 0 ? this.diff() : 0);
  }

  protected reset(): void {
    this.send(null, 0);
  }

  private send(amount: number | null, add: number): void {
    this.popup.send(this.cards.setBillAmount(this.data.cardId, this.bill.id, amount, skipErrorSnackbar()), this.form, () => {
      this.notification.success('Bill amount saved');
      this.popup.finish({ add });
    });
  }
}
