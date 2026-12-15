import { AbstractControl, ValidationErrors, Validators } from '@angular/forms';
import { MAX_AMOUNT, maxAmount, twoDecimals } from './validators';
import { todayIso } from './date.utils';
import { evaluateAmount, normaliseExpression } from './amount-expression';

/**
 * One set of expense rules for every place that edits expenses (R1 AC1–AC2, NFR3; v14.2, design §25.8): the form
 * (number field) and Add several (text cells). The server checks the same again.
 */
export const AMOUNT_VALIDATORS = [Validators.required, Validators.min(0.01), twoDecimals, maxAmount];

/**
 * v16.8 (R73 AC2): the expense form's amount is text that may be a sum ("120+45"). Empty → required; a lone 0 →
 * min; a sum still being typed ("12+") or one that can't be read → `sum` with the reason (shown under the field).
 */
export function amountSum(control: AbstractControl<string | number | null>): ValidationErrors | null {
  const text = normaliseExpression(String(control.value ?? ''));
  if (!text) return { required: true };
  const r = evaluateAmount(text);
  if (r.kind === 'ok') return null;
  if (r.kind === 'invalid') return { sum: r.message };
  return /^[0.]+$/.test(text) ? { min: true } : { sum: 'Finish the sum' };
}

/** The value of an amount typed as text or a sum; null while it can't be read. */
export function amountOf(value: string | number | null | undefined): number | null {
  const r = evaluateAmount(normaliseExpression(String(value ?? '')));
  return r.kind === 'ok' ? r.value : null;
}

/** "1,200.50" / "₹ 60" → 1200.5 / 60; anything else → NaN. Empty → null. */
export function readAmount(text: string | null | undefined): number | null {
  const t = (text ?? '').replace(/[₹,\s]/g, '');
  if (!t) return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN;
}

/** Amount typed as text (Add several's cells): the same errors as AMOUNT_VALIDATORS give a number field. */
export function amountText(control: AbstractControl<string | null>): ValidationErrors | null {
  const value = readAmount(control.value);
  if (value === null) return { required: true };
  if (Number.isNaN(value)) return { number: true };
  if (value < 0.01) return { min: true };
  const t = String(control.value).replace(/[₹,\s]/g, '');
  const dot = t.indexOf('.');
  if (dot >= 0 && t.length - dot - 1 > 2) return { decimals: true };
  if (value > MAX_AMOUNT) return { tooLarge: true };
  return null;
}

/** `YYYY-MM-DD` text, not in the future (R1 AC1). */
export function isoDateNotFuture(control: AbstractControl<string | null>): ValidationErrors | null {
  const v = control.value ?? '';
  if (!v) return { required: true };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { date: true };
  return v > todayIso() ? { future: true } : null;
}

export type ExpenseField = 'amount' | 'categoryId' | 'date' | 'merchant' | 'note' | 'userId' | 'paymentMethod';

/** The message for a field's first error — the same words in the form and in Add several. */
export function expenseErrorMessage(field: ExpenseField, errors: ValidationErrors | null): string {
  if (!errors) return '';
  if (errors['server']) return errors['server'];
  if (errors['paste']) return errors['paste'];
  switch (field) {
    case 'amount':
      if (errors['sum']) return errors['sum'];
      if (errors['required']) return 'Amount is required';
      if (errors['min']) return 'Amount must be greater than 0';
      if (errors['decimals']) return 'Use at most 2 decimals (paise)';
      if (errors['tooLarge']) return 'Amount is too large (max ₹100 crore)';
      return 'Enter a valid amount';
    case 'categoryId':
      return 'Choose a category';
    case 'date':
      if (errors['matDatepickerMax'] || errors['future']) return 'Date cannot be in the future';
      if (errors['matDatepickerParse'] || errors['date']) return 'Enter a date as dd/mm/yyyy';
      return 'Date is required';
    case 'merchant':
      if (errors['required'] || errors['pattern']) return 'Shop is required';
      return 'At most 50 characters';
    case 'note':
      return 'At most 200 characters';
    case 'userId':
      return 'Choose who spent it';
    default:
      return 'Invalid value';
  }
}
