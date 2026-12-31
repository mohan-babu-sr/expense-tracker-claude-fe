import { Component, input, output } from '@angular/core';
import { Observable, catchError, defaultIfEmpty, of, switchMap } from 'rxjs';
import { UnpaidCard } from '../../models';
import { CardPayments } from '../card-payment-sheet/card-payment-sheet';

/** How the leave and the delete window end when a card is to be paid first. */
export interface PayCard {
  pay: string;
}

/**
 * v26.0 (R122 AC16): the window closes, Record payment opens with all that is open on the card, then the window comes back with what is
 * left. One after the other: on the phone a sheet can't lie on another one.
 */
export function payThenBack<R>(result: R | PayCard | undefined, payments: CardPayments, back: () => Observable<R | undefined>): Observable<R | undefined> {
  if (!result || typeof result !== 'object' || !('pay' in result)) return of(result as R | undefined);
  return payments.openFor(result.pay, true).pipe(
    catchError(() => of(null)), // said in a message already
    defaultIfEmpty(null),
    switchMap(back),
  );
}

/** My cards that must be paid before I can leave the group or delete my account. */
@Component({
  selector: 'app-unpaid-cards',
  standalone: false,
  templateUrl: './unpaid-cards.html',
  styleUrl: './unpaid-cards.scss',
})
export class UnpaidCards {
  readonly cards = input.required<UnpaidCard[]>();
  readonly pay = output<string>();
}
