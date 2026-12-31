import { Expense } from '../models';
import { shortDate } from './card-text';

/* Money that came back (v26.0, R123): `amount` is what is left, the price is still known. */

export const paise = (n: number): number => Math.round(n * 100) / 100;
export const fullPrice = (e: Pick<Expense, 'amount' | 'refund'>): number => paise(e.amount + (e.refund?.amount ?? 0));
export const refundTag = (e: Pick<Expense, 'amount' | 'refund'>): string => (!e.refund ? '' : e.amount > 0 ? 'Part refunded' : 'Refunded');
export const refundDates = (e: Pick<Expense, 'date' | 'refund'>): string => (e.refund ? `Paid on ${shortDate(e.date)} · Refund on ${shortDate(e.refund.date)}` : '');
