import { Component, computed, inject, input, signal } from '@angular/core';
import { filter } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { CardPayments } from '../../../shared/components/card-payment-sheet/card-payment-sheet';
import { AddExpenseFlow } from '../../../shared/components/expense-form-dialog/add-expense-flow.service';
import { FormWindow } from '../../../shared/components/form/form-window';
import { CardDetails, CardPayment, CardRow } from '../../../shared/models';
import { billName, billResult, dueChip, expenseCount, shortDate } from '../../../shared/utils/card-text';
import { dayLabel, daysUntil } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { refundDates } from '../../../shared/utils/refund';
import { amountsHidden } from '../../../shared/utils/privacy';
import { BillAmountSheet } from '../bill-amount-sheet/bill-amount-sheet';

/** Older bills shown before "Show all". */
const HISTORY_SHOWN = 6;

/** Rows of the next bill on a laptop, so its box is about as high as the one beside it (R128 AC4). */
const ROWS_WITH_BILL = 5;
const ROWS_ALONE = 4;

/** "Wed 20 Jan" / "Today": lists say the day without the date twice. */
const day = (iso: string) => dayLabel(iso).replace(/^(Today|Yesterday),.*/, '$1');

/** One card of mine (v26.0, R122 AC8–AC15, design §81.6): what to pay, the last bill, the next one so far, older bills. */
@Component({
  selector: 'app-card-view',
  standalone: false,
  templateUrl: './card-view.html',
  styleUrl: './card-view.scss',
})
export class CardView {
  readonly card = input.required<CardDetails>();

  private readonly payments = inject(CardPayments);
  private readonly forms = inject(FormWindow);
  private readonly addExpense = inject(AddExpenseFlow);
  private readonly me = inject(AuthService).userMe;
  private readonly layout = inject(LayoutService);
  protected readonly hidden = amountsHidden;
  /** Two columns beside the list on a laptop; a tablet shows the older bills before the long lists, as drawn. */
  protected readonly shape = computed<'phone' | 'tablet' | 'wide'>(() => (this.layout.isPhone() ? 'phone' : this.layout.navMode() === 'side' ? 'wide' : 'tablet'));

  protected readonly billName = billName;
  protected readonly date = shortDate;
  protected readonly expenseCount = expenseCount;
  protected readonly result = billResult;

  protected readonly bill = computed(() => this.card().bill);
  protected readonly removed = computed(() => !!this.card().removedOn);

  protected readonly top = computed(() => {
    const { bill, next, left } = this.card();
    if (!bill || bill.state === 'nothing') {
      return { label: 'Nothing to pay', line: `The next bill closes on ${shortDate(next.closesOn)}`, chip: null, paid: '', pct: null };
    }
    const extra = bill.left < 0 ? `${inrExact(-bill.left)} extra went to the next bill` : 'No more reminders until the next bill';
    return {
      label: left > 0 ? 'Left to pay' : 'This bill is paid',
      line: left > 0 ? `${billName(bill.closesOn)}, to pay by ${shortDate(bill.dueOn)}` : extra,
      chip: dueChip(bill, true),
      paid: `${inrExact(bill.paid)} paid of ${inrExact(bill.total)}`,
      // The bar would tell how much, so it is empty while amounts are hidden (AC24).
      pct: this.hidden() ? 0 : Math.min(100, (bill.paid / bill.total) * 100),
    };
  });

  /** Laptop, nothing to pay: the box has room for the next dates. null = the usual line. */
  protected readonly idle = computed(() => {
    const bill = this.bill();
    if (this.shape() !== 'wide' || (bill && bill.state !== 'nothing')) return null;
    return bill ? 'Nothing is left on the last bill' : 'There is no bill yet';
  });
  protected readonly inDays = (iso: string) => {
    const days = daysUntil(iso);
    return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  };

  protected readonly allHistory = signal(false);
  protected readonly history = computed(() => (this.allHistory() ? this.card().history : this.card().history.slice(0, HISTORY_SHOWN)));

  protected readonly rows = computed(() =>
    this.card().rows.map((r) => {
      const who = r.user ? (r.user.id === this.me()?.user.id ? 'You' : r.user.name) : 'Former member';
      return {
        ...r,
        title: `${r.kind === 'refund' ? 'Refund, ' : ''}${r.merchant || r.category?.name || 'Expense'}`,
        meta: [who, r.category?.name, day(r.date)].filter(Boolean).join(' · '),
        refunded: r.kind === 'expense' && r.refund ? { dates: refundDates(r) } : null,
      };
    }),
  );

  protected readonly allRows = signal(false);
  protected readonly shownRows = computed(() =>
    this.shape() !== 'wide' || this.allRows() ? this.rows() : this.rows().slice(0, this.bill() ? ROWS_WITH_BILL : ROWS_ALONE),
  );

  protected readonly paidOn = (p: CardPayment) => `Paid on ${dayLabel(p.date).replace(/^(Today|Yesterday), /, '')}`;
  protected trackRow(r: CardRow): string {
    return r.kind + r.id;
  }

  protected pay(): void {
    this.payments.open({ card: this.card() }).subscribe();
  }

  protected editPayment(payment: CardPayment): void {
    this.payments.open({ card: this.card(), payment }).subscribe();
  }

  /** Fees or interest may become an expense: Add expense opens with the amount, the closing day and the card. */
  protected correct(): void {
    const card = this.card();
    const bill = this.bill()!;
    BillAmountSheet.open(this.forms, card.id, bill)
      .pipe(filter((r) => !!r?.add))
      .subscribe((r) => this.addExpense.open({ amount: r!.add, date: bill.closesOn, paymentMethod: 'Card', cardId: card.id }).subscribe());
  }
}
