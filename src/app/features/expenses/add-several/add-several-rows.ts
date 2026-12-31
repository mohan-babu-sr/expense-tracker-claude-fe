import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ExpenseInput, PaymentMethod } from '../../../shared/models';
import { amountOf, amountSum, isoDateNotFuture } from '../../../shared/utils/expense-validators';

/** Add several (R55): at most this many rows (the server's limit too). */
export const MAX_ROWS = 100;
/** R55 AC2: a fresh page starts with one empty expense, open. */
export const START_ROWS = 1;

/** One row as typed — also what the draft keeps on this device (R55 AC8). */
export interface RowValue {
  date: string;
  /** Text as typed ("1200.50", "120+45"), read with amountOf() when saving. */
  amount: string;
  categoryId: string;
  merchant: string;
  note: string;
  paymentMethod: PaymentMethod | null;
  /** v26.0: with Card; null = another card. Not in an older draft. */
  cardId: string | null;
  userId: string;
  /** v24.0; not in a draft of an older version. */
  labelIds: string[];
}

export type RowGroup = FormGroup<{
  date: FormControl<string>;
  amount: FormControl<string>;
  categoryId: FormControl<string>;
  merchant: FormControl<string>;
  note: FormControl<string>;
  paymentMethod: FormControl<PaymentMethod | null>;
  cardId: FormControl<string | null>;
  userId: FormControl<string>;
  labelIds: FormControl<string[]>;
}>;

/** The fields in screen order: the first wrong one is the one the list tells about and Save all opens. */
export const COLUMNS = ['amount', 'merchant', 'categoryId', 'date', 'userId', 'paymentMethod', 'note'] as const;
export type Column = (typeof COLUMNS)[number];

/** Same rules as one Add (R1) — shared validators, so the messages match the form's. */
export function rowGroup(v: RowValue): RowGroup {
  return new FormGroup({
    date: new FormControl(v.date, { nonNullable: true, validators: isoDateNotFuture }),
    amount: new FormControl(v.amount, { nonNullable: true, validators: amountSum }),
    categoryId: new FormControl(v.categoryId, { nonNullable: true, validators: Validators.required }),
    // T204: the shop is required here (not in one Add) — blank spaces don't count.
    merchant: new FormControl(v.merchant, {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)],
    }),
    note: new FormControl(v.note, { nonNullable: true, validators: Validators.maxLength(200) }),
    paymentMethod: new FormControl<PaymentMethod | null>(v.paymentMethod),
    cardId: new FormControl<string | null>(v.cardId ?? null),
    userId: new FormControl(v.userId, { nonNullable: true, validators: Validators.required }),
    labelIds: new FormControl(v.labelIds, { nonNullable: true }),
  });
}

/**
 * Nothing typed that matters (R55 AC5: fully empty rows are ignored). Date, Paid by and Payment are filled in by
 * default, so they don't make a row "not empty" on their own.
 */
export function isEmptyRow(v: Partial<RowValue>): boolean {
  return !(v.amount ?? '').trim() && !v.categoryId && !(v.merchant ?? '').trim() && !(v.note ?? '').trim() && !v.labelIds?.length;
}

/** A filled-in row → the API body (as one Add). */
export function toInput(v: RowValue): ExpenseInput {
  return {
    amount: amountOf(v.amount) ?? 0,
    categoryId: v.categoryId,
    date: v.date,
    merchant: v.merchant.trim() || null,
    note: v.note.trim() || null,
    paymentMethod: v.paymentMethod,
    ...(v.paymentMethod === 'Card' && { cardId: v.cardId }),
    userId: v.userId,
    ...(v.labelIds.length && { labelIds: v.labelIds }),
  };
}
