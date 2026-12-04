import { formatCurrency } from '@angular/common';
import { Pipe, PipeTransform } from '@angular/core';

/**
 * Rupees with Indian digit grouping (scope decision "INR only"):
 *   {{ 123456   | inrCurrency }}        → ₹1,23,456      (v11, R40: paise only when there are any)
 *   {{ 123456.5 | inrCurrency }}        → ₹1,23,456.50
 *   {{ 123456.5 | inrCurrency: false }} → ₹1,23,457      (always rounded — chart labels)
 *   {{ 123456   | inrCurrency: true }}  → ₹1,23,456.00   (always paise)
 *
 * Why not the built-in `currency` pipe? It works too (`currency:'INR':'symbol':'1.2-2':'en-IN'`),
 * but repeating those 4 arguments in every template is error-prone; this pipe fixes them in one place.
 * The 'en-IN' locale data is registered in AppModule.
 */
@Pipe({
  name: 'inrCurrency',
  standalone: false,
})
export class InrCurrencyPipe implements PipeTransform {
  transform(value: number | null | undefined, showPaise?: boolean): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '';
    // Round to paise first, so 12.004 counts as a whole-rupee amount and doesn't print "₹12.00".
    const paise = showPaise ?? Math.round(value * 100) % 100 !== 0;
    return formatCurrency(value, 'en-IN', '₹', 'INR', paise ? '1.2-2' : '1.0-0');
  }
}
