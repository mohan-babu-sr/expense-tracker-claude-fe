import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ExpenseInput, PaymentMethod } from '../../../shared/models';
import { amountText, isoDateNotFuture, readAmount } from '../../../shared/utils/expense-validators';

/** Add several (R55): at most this many rows (the server's limit too). */
export const MAX_ROWS = 100;
/** R55 AC2 (changed T208): a fresh page starts with one empty row — selected in the panel / the first card. */
export const START_ROWS = 1;

/** One row as typed — also what the draft keeps on this device (R55 AC8). */
export interface RowValue {
  date: string;
  /** Text as typed ("1,200.50") — read with readAmount() when saving. */
  amount: string;
  categoryId: string;
  merchant: string;
  note: string;
  paymentMethod: PaymentMethod | null;
  userId: string;
}

export type RowGroup = FormGroup<{
  date: FormControl<string>;
  amount: FormControl<string>;
  categoryId: FormControl<string>;
  merchant: FormControl<string>;
  note: FormControl<string>;
  paymentMethod: FormControl<PaymentMethod | null>;
  userId: FormControl<string>;
}>;

/** The cells in screen order — the keyboard (Enter, Ctrl+D) and paste walk this list. */
export const COLUMNS = ['date', 'amount', 'categoryId', 'merchant', 'note', 'paymentMethod', 'userId'] as const;
export type Column = (typeof COLUMNS)[number];

/** Same rules as one Add (R1) — shared validators, so the messages match the form's. */
export function rowGroup(v: RowValue): RowGroup {
  return new FormGroup({
    date: new FormControl(v.date, { nonNullable: true, validators: isoDateNotFuture }),
    amount: new FormControl(v.amount, { nonNullable: true, validators: amountText }),
    categoryId: new FormControl(v.categoryId, { nonNullable: true, validators: Validators.required }),
    // T204: the shop is required here (not in one Add) — blank spaces don't count.
    merchant: new FormControl(v.merchant, {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)],
    }),
    note: new FormControl(v.note, { nonNullable: true, validators: Validators.maxLength(200) }),
    paymentMethod: new FormControl<PaymentMethod | null>(v.paymentMethod),
    userId: new FormControl(v.userId, { nonNullable: true, validators: Validators.required }),
  });
}

/**
 * Nothing typed that matters (R55 AC5: fully empty rows are ignored). Date, Paid by and Payment are filled in by
 * default, so they don't make a row "not empty" on their own.
 */
export function isEmptyRow(v: Partial<RowValue>): boolean {
  return !(v.amount ?? '').trim() && !v.categoryId && !(v.merchant ?? '').trim() && !(v.note ?? '').trim();
}

/** A filled-in row → the API body (as one Add). */
export function toInput(v: RowValue): ExpenseInput {
  return {
    amount: readAmount(v.amount) ?? 0,
    categoryId: v.categoryId,
    date: v.date,
    merchant: v.merchant.trim() || null,
    note: v.note.trim() || null,
    paymentMethod: v.paymentMethod,
    userId: v.userId,
  };
}
