import { Pipe, PipeTransform } from '@angular/core';
import { PAYMENT_METHOD_MAP } from '../constants';
import { CardOnExpense, PaymentMethod } from '../models';
import { cardLine } from '../utils/card-text';

/**
 * API value → display text:  {{ 'NetBanking' | paymentMethodLabel }} → "Net Banking".
 * v26.0: with the expense's card its name, when I may know it: "Everyday card •• 4821".
 * Empty/unknown values render as '' (or the raw value), never "undefined".
 */
@Pipe({
  name: 'paymentMethodLabel',
  standalone: false,
})
export class PaymentMethodLabelPipe implements PipeTransform {
  transform(value: PaymentMethod | null | undefined, card?: CardOnExpense | null): string {
    if (!value) return '';
    if (value === 'Card' && card) return cardLine(card);
    return PAYMENT_METHOD_MAP[value]?.label ?? value;
  }
}
