import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { CardService } from '../../../core/services/card.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PAYMENT_METHOD_MAP } from '../../../shared/constants';
import { Expense, ExpenseInput } from '../../../shared/models';
import { cardLine } from '../../../shared/utils/card-text';
import { closedMonthEffects } from '../../../shared/utils/closed-month';
import { currentMonth } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { payKey, readPayKey, withOwn } from '../../../shared/utils/payment-key';
import { fullPrice, paise } from '../../../shared/utils/refund';

/** What can be edited in the table (R59 AC1, as changed in T202: no date cell). */
export type InlineField = 'amount' | 'merchant' | 'note' | 'paymentMethod' | 'categoryId';
export type InlineValue = string | number | null;

const LABELS: Record<InlineField, string> = {
  amount: 'amount',
  merchant: 'shop',
  note: 'note',
  paymentMethod: 'payment method',
  categoryId: 'category',
};

/**
 * Edit in the table (v14.3, R59, design §25.11) — the part that isn't UI, provided by the Expenses page so its cells
 * share it: who may edit (my own, laptop, a mouse — not touch), how a value reads in the confirm, what it does to a
 * closed month (R31), and the save itself (the normal PUT with the full body) with "Amount changed · Undo" (5 s).
 */
@Injectable()
export class InlineExpenseEdit {
  private readonly auth = inject(AuthService);
  private readonly expenses = inject(ExpenseService);
  readonly cards = inject(CardService);
  private readonly group = inject(GroupService);
  private readonly layout = inject(LayoutService);
  private readonly notification = inject(NotificationService);
  /** The group's categories — the picker's list and names for the confirm. */
  readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });
  /** Saved or undone → the page reloads the list and totals (R59 AC5). */
  readonly changed$ = new Subject<void>();

  canEdit(e: Expense): boolean {
    return this.auth.canChange(e) && !this.layout.isMobile() && this.layout.hasHover();
  }

  label(field: InlineField): string {
    return LABELS[field];
  }

  /** The value as the confirm says it: "₹250", "UPI", "Food", "“Swiggy”", "empty". */
  show(field: InlineField, value: InlineValue, e?: Expense): string {
    if (field === 'amount') return inrExact(Number(value));
    if (value === null || value === '') return field === 'paymentMethod' ? 'none' : 'empty';
    if (field === 'paymentMethod') {
      const { paymentMethod, cardId } = readPayKey(String(value));
      const card = cardId && withOwn(this.cards.choices(), e?.card).find((c) => c.id === cardId);
      return card ? cardLine(card) : PAYMENT_METHOD_MAP[paymentMethod!].label;
    }
    if (field === 'categoryId') return this.categories().find((c) => c.id === value)?.name ?? 'another category';
    return `“${value}”`;
  }

  current(e: Expense, field: InlineField): InlineValue {
    if (field === 'merchant') return e.merchant ?? '';
    if (field === 'note') return e.note ?? '';
    if (field === 'paymentMethod') return payKey(e.paymentMethod, e.card?.id) || null;
    if (field === 'amount') return fullPrice(e); // v26.0 (R123): the price is what is typed, the refund stays
    return e[field];
  }

  /** R31: lines for the closed-month dialog — only an amount or a category (counted ↔ not counted) moves money. */
  closedLines(e: Expense, field: InlineField, value: InlineValue): string[] {
    if (field !== 'amount' && field !== 'categoryId') return [];
    const excluded = this.group.excludedCategoryId();
    const after = field === 'amount' ? { amount: Number(value) - (e.refund?.amount ?? 0), categoryId: e.categoryId } : { amount: e.amount, categoryId: String(value) };
    return closedMonthEffects(
      { date: e.date, amount: e.amount, counted: e.categoryId !== excluded },
      { date: e.date, amount: after.amount, counted: after.categoryId !== excluded },
      currentMonth(),
      this.auth.userMe()?.group?.planStartMonth,
    );
  }

  /** Saves one field (R59 AC4: the normal edit); true = saved. Errors are shown by the interceptor. */
  save(e: Expense, field: InlineField, value: InlineValue): Observable<boolean> {
    return this.expenses.update(e.id, this.body(e, { [field]: value })).pipe(
      tap(() => {
        this.changed$.next();
        const name = this.label(field);
        this.notification
          .undo(`${name[0].toUpperCase()}${name.slice(1)} changed`, 'Undo', 5000)
          .pipe(switchMap(() => this.expenses.update(e.id, this.body(e, {}))))
          .subscribe(() => {
            this.notification.success('Change undone');
            this.changed$.next();
          });
      }),
      map(() => true),
      catchError(() => of(false)),
    );
  }

  /** The full PUT body: the expense as it is, with `patch` on top (empty text → none). */
  private body(e: Expense, patch: Partial<Record<InlineField, InlineValue>>): ExpenseInput {
    const v = { ...this.currentAll(e), ...patch };
    const text = (t: InlineValue) => (typeof t === 'string' && t.trim() ? t.trim() : null);
    return {
      amount: paise(Number(v.amount) - (e.refund?.amount ?? 0)),
      categoryId: String(v.categoryId),
      date: e.date,
      merchant: text(v.merchant),
      note: text(v.note),
      ...readPayKey(String(v.paymentMethod ?? '')),
      userId: e.userId,
    };
  }

  private currentAll(e: Expense): Record<InlineField, InlineValue> {
    const now = (field: InlineField) => this.current(e, field);
    return { amount: now('amount'), categoryId: e.categoryId, merchant: now('merchant'), note: now('note'), paymentMethod: now('paymentMethod') };
  }
}
