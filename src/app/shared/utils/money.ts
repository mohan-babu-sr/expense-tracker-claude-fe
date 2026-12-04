import { InrCurrencyPipe } from '../pipes/inr-currency.pipe';

const inr = new InrCurrencyPipe();

/**
 * An exact amount for sentences (confirm dialogs, messages): Indian digit grouping, paise only when there are any —
 * 1500 → "₹1,500", 1500.5 → "₹1,500.50". Templates use the `inrCurrency` pipe instead.
 */
export function inrExact(amount: number): string {
  return inr.transform(amount, !Number.isInteger(amount));
}
