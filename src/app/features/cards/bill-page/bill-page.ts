import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { merge, switchMap } from 'rxjs';
import { CardService } from '../../../core/services/card.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { CardPayments } from '../../../shared/components/card-payment-sheet/card-payment-sheet';
import { FormWindow } from '../../../shared/components/form/form-window';
import { CardBill, CardFields, CardPayment } from '../../../shared/models';
import { billName, billResult, expenseCount, shortDate } from '../../../shared/utils/card-text';
import { dayLabel } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { BillAmountSheet } from '../bill-amount-sheet/bill-amount-sheet';

/** An older bill with its payments and the way to its expenses (v26.0, R122 AC10, AC12, AC15). */
@Component({
  selector: 'app-bill-page',
  standalone: false,
  templateUrl: './bill-page.html',
  styleUrl: './bill-page.scss',
})
export class BillPage {
  private readonly cards = inject(CardService);
  private readonly payments = inject(CardPayments);
  private readonly forms = inject(FormWindow);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly cameFromApp = !!this.router.currentNavigation()?.previousNavigation;
  private readonly params = toSignal(inject(ActivatedRoute).paramMap, { requireSync: true });

  protected readonly data = signal<{ card: CardFields; bill: CardBill; newest: boolean } | null>(null);
  protected readonly error = signal<'' | 'gone' | 'failed'>('');
  protected readonly date = shortDate;
  protected readonly expenseCount = expenseCount;
  protected readonly title = computed(() => (this.data() ? billName(this.data()!.bill.closesOn) : 'Bill'));

  protected readonly result = computed(() => {
    const { bill } = this.data()!;
    const moved = bill.state === 'moved';
    const r = moved ? { text: `${inrExact(bill.left)} not paid`, bad: true } : billResult(bill);
    return { ...r, icon: r.bad ? 'warning' : 'check', more: moved ? `It was moved to the bill of ${shortDate(bill.movedTo!)}, so you pay it there.` : '' };
  });

  constructor() {
    this.load();
    merge(this.cards.changed$, inject(RefreshService).refresh$).pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  protected load(): void {
    this.error.set('');
    this.cards.bill(this.params().get('id')!, this.params().get('billId')!).subscribe({
      next: (data) => this.data.set(data),
      error: (err: HttpErrorResponse) => this.error.set(err.status === 404 ? 'gone' : this.data() ? '' : 'failed'),
    });
  }

  protected readonly day = (p: CardPayment) => dayLabel(p.date);

  protected edit(payment: CardPayment): void {
    this.cards
      .get(this.data()!.card.id)
      .pipe(switchMap((card) => this.payments.open({ card, payment })))
      .subscribe();
  }

  protected correct(): void {
    BillAmountSheet.open(this.forms, this.data()!.card.id, this.data()!.bill).subscribe();
  }

  protected readonly back = () => {
    if (this.cameFromApp) this.location.back();
    else void this.router.navigate(['/cards', this.params().get('id')], { replaceUrl: true });
  };
}
