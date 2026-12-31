import { Component, Injectable, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable, filter, switchMap } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { CardService } from '../../../core/services/card.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CardBill, CardDetails, CardPayment } from '../../models';
import { rupees } from '../../utils/amount-text';
import { shortDate } from '../../utils/card-text';
import { dayLabel, todayIso } from '../../utils/date.utils';
import { amountOf, amountSum } from '../../utils/expense-validators';
import { inrExact } from '../../utils/money';
import { saveOnce } from '../../utils/save-once';
import { FormAmount } from '../form/form-amount';
import { AMOUNT_WORDS, formPopup, popupData } from '../form/form-popup';
import { FormWindow } from '../form/form-window';

export interface CardPaymentData {
  card: CardDetails;
  /** All that is open, spending not billed yet included: before removing the card, leaving the group. */
  everything?: boolean;
  /** Change this one; without it a new one is recorded. */
  payment?: CardPayment;
}

const paise = (n: number) => Math.round(n * 100) / 100;

/**
 * Record, change or delete a payment of a card's bill (v26.0, R122 AC14, AC15, design §81.6). Never an expense: that is said in the
 * window. The page behind loads again through `CardService.changed$`. Closes with true when something was saved.
 */
@Component({
  selector: 'app-card-payment-sheet',
  standalone: false,
  templateUrl: './card-payment-sheet.html',
  styleUrl: './card-payment-sheet.scss',
})
export class CardPaymentSheet {
  private readonly cards = inject(CardService);
  private readonly notification = inject(NotificationService);
  private readonly once = saveOnce();
  protected readonly popup = formPopup<boolean>();
  protected readonly phone = inject(LayoutService).isPhone;
  private readonly data = popupData<CardPaymentData>();
  protected readonly card = this.data.card;
  protected readonly payment = this.data.payment;

  /** What "All" pays. */
  private readonly open = this.data.everything ? this.card.owed : this.card.left;
  private readonly bills = [...this.card.history].reverse().concat(this.card.bill ?? []);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    amount: [String(this.payment?.amount ?? (this.open || '')), amountSum],
    date: [this.payment?.date ?? todayIso(), Validators.required],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  private readonly amount = computed(() => amountOf(this.value().amount) ?? 0);
  private readonly field = viewChild.required(FormAmount);

  protected readonly date = computed(() => dayLabel(this.value().date!));
  /** A payment belongs to the last bill closed before its day. */
  private readonly target = computed<CardBill | undefined>(() => this.bills.filter((b) => b.closesOn < this.value().date!).at(-1));
  private readonly newest = this.card.bill;
  private readonly old = this.payment ? this.bills.find((b) => b.payments.some((p) => p.id === this.payment!.id)) : undefined;
  /** The payment is on a bill that is closed for good: what is missing is on the newest one (AC15). */
  protected readonly onOldBill = !!this.old && this.old.id !== this.newest?.id;

  protected readonly hint = computed(() => {
    if (this.payment) return this.old ? `for the bill of ${shortDate(this.old.closesOn)}` : '';
    if (this.data.everything) return this.newest && this.card.left > 0 ? 'the bill and what is not billed yet' : 'not billed yet';
    return this.newest ? `${inrExact(this.card.left)} left · due ${shortDate(this.newest.dueOn)}` : '';
  });

  protected readonly part = computed(() => {
    const a = this.amount();
    return a === this.open ? 'all' : a === paise(this.open / 2) ? 'half' : 'other';
  });
  protected readonly otherLabel = computed(() => (this.part() === 'other' && this.amount() ? rupees(this.amount()) : 'Other'));

  /** What the payment changes: on this bill, on the next one, for the reminders. */
  protected readonly effect = computed<{ label: string; value: string }[]>(() => {
    const amount = this.amount();
    if (this.onOldBill) {
      const less = paise(this.payment!.amount - amount);
      const bill = shortDate(this.newest!.closesOn);
      return [
        { label: `${less < 0 ? 'Taken off' : 'Added to'} the bill of ${bill}`, value: inrExact(Math.abs(less)) },
        { label: 'Reminders', value: 'No change' },
      ];
    }
    // The bill's own `left` is below 0 when too much was paid already.
    const now = this.data.everything ? this.card.owed : (this.newest?.left ?? 0);
    const left = paise(now + (this.payment?.amount ?? 0) - amount);
    const target = this.target();
    const rows = [{ label: this.data.everything ? 'Left on this card' : 'Left on this bill', value: inrExact(Math.max(0, left)) }];
    if (left < 0) rows.push({ label: 'Extra, for the next bill', value: inrExact(-left) });
    if (target && this.newest && target.id !== this.newest.id) rows.push({ label: 'Counts for', value: `the bill of ${shortDate(target.closesOn)}` });
    if (this.card.remindDays) rows.push({ label: 'Reminders', value: left > 0 ? `Continue, for ${inrExact(left)}` : 'Stop until the next bill' });
    return rows;
  });

  protected readonly text = computed(() => {
    if (!this.payment) return 'Not an expense: your spending, budgets and limits stay the same.';
    const was = inrExact(this.payment.amount);
    return `If you delete it, ${was} ${this.onOldBill ? `comes back on the bill of ${shortDate(this.newest!.closesOn)}` : 'is left to pay again'}. Your spending stays the same.`;
  });
  protected readonly saveLabel = computed(() => (this.payment ? 'Save' : this.amount() ? `Record ${rupees(this.amount())}` : 'Record payment'));

  protected set(part: 'all' | 'half'): void {
    this.write(part === 'all' ? this.open : paise(this.open / 2));
  }

  protected other(): void {
    if (this.part() !== 'other') this.write(null);
    this.field().type();
  }

  private write(amount: number | null): void {
    this.form.controls.amount.setValue(String(amount ?? ''));
    this.form.controls.amount.markAsDirty();
  }

  protected error(field: 'amount' | 'date'): string {
    return this.popup.error(this.form.controls[field], field === 'amount' ? AMOUNT_WORDS : { else: 'Choose a day' });
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const input = { amount: this.amount(), date: this.form.getRawValue().date };
    const request = this.payment
      ? this.cards.updatePayment(this.card.id, this.payment.id, input, skipErrorSnackbar())
      : this.cards.addPayment(this.card.id, input, this.once.id, skipErrorSnackbar());
    this.popup.send(
      request,
      this.form,
      () => {
        this.notification.success(this.payment ? 'Payment changed' : 'Payment recorded');
        this.popup.finish(true);
      },
      (err) => this.once.failed(err),
    );
  }

  protected remove(): void {
    const { id } = this.payment!;
    this.popup.send(this.cards.deletePayment(this.card.id, id, skipErrorSnackbar()), this.form, () => {
      this.popup.close(true);
      this.notification
        .undo('Payment deleted')
        .pipe(switchMap(() => this.cards.restorePayment(this.card.id, id)))
        .subscribe(() => this.notification.success('Payment restored'));
    });
  }
}

/** Opens it from anywhere: Cards, Upcoming, before leaving. Without the card's details they are asked for first. */
@Injectable({ providedIn: 'root' })
export class CardPayments {
  private readonly forms = inject(FormWindow);
  private readonly cards = inject(CardService);

  open(data: CardPaymentData): Observable<true> {
    return this.forms
      .open<CardPaymentSheet, CardPaymentData, boolean>(CardPaymentSheet, { data, label: data.payment ? 'Edit payment' : `Pay ${data.card.name}` })
      .pipe(filter((saved): saved is true => saved === true));
  }

  openFor(id: string, everything = false): Observable<true> {
    return this.cards.get(id).pipe(switchMap((card) => this.open({ card, everything })));
  }
}
