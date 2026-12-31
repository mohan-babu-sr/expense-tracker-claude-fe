import { Component, computed, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Observable, catchError, filter, of, switchMap } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CardService } from '../../../core/services/card.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Expense } from '../../models';
import { rupees } from '../../utils/amount-text';
import { closedMonthEffects } from '../../utils/closed-month';
import { currentMonth, dayLabel, todayIso } from '../../utils/date.utils';
import { amountOf, amountSum } from '../../utils/expense-validators';
import { inrExact } from '../../utils/money';
import { fullPrice, paise } from '../../utils/refund';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { FormAmount } from '../form/form-amount';
import { AMOUNT_WORDS, formPopup, popupData } from '../form/form-popup';
import { FormWindow } from '../form/form-window';

/** Money that came back (v26.0, R123, design §81.5): stored on the expense at once, no second entry. Closes with the changed expense. */
@Component({
  selector: 'app-refund-sheet',
  standalone: false,
  templateUrl: './refund-sheet.html',
  styleUrl: './refund-sheet.scss',
})
export class RefundSheet {
  private readonly expenses = inject(ExpenseService);
  private readonly events = inject(ExpenseEventsService);
  private readonly notification = inject(NotificationService);
  private readonly group = inject(GroupService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  protected readonly popup = formPopup<Expense>();
  protected readonly expense = popupData<Expense>();
  private readonly full = fullPrice(this.expense);
  protected readonly hint = `of ${inrExact(this.full)}${this.expense.merchant ? ` at ${this.expense.merchant}` : ''}`;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    amount: [String(this.expense.refund?.amount ?? this.full), [amountSum, (c: AbstractControl<string>) => ((amountOf(c.value) ?? 0) > this.full ? { most: true } : null)]],
    date: [this.expense.refund?.date ?? todayIso(), Validators.required],
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  private readonly amount = computed(() => amountOf(this.value().amount) ?? 0);
  private readonly field = viewChild.required(FormAmount);
  protected readonly date = computed(() => dayLabel(this.value().date!));

  protected readonly part = computed(() => (this.amount() === this.full ? 'whole' : this.amount() === paise(this.full / 2) ? 'half' : 'other'));
  protected readonly otherLabel = computed(() => (this.part() === 'other' && this.amount() ? rupees(this.amount()) : 'Other'));

  /** The open bill of my own card; a refund always lowers that one (AC4). */
  private readonly next = toSignal(
    this.expense.card?.name && !this.expense.card.removed ? inject(CardService).get(this.expense.card.id, skipErrorSnackbar()).pipe(catchError(() => of(null))) : of(null),
    { initialValue: null },
  );
  protected readonly effect = computed(() => {
    const left = Math.max(0, paise(this.full - this.amount()));
    const rows = [{ label: 'Counts as spending', value: inrExact(left) }];
    const next = this.next()?.next;
    const was = this.expense.refund;
    if (next && this.value().date! >= next.from) {
      const already = was && was.date >= next.from ? was.amount : 0;
      rows.push({ label: 'Next bill so far', value: inrExact(paise(next.soFar + already - this.amount())) });
    }
    return rows;
  });
  protected readonly saveLabel = computed(() => (this.amount() ? `Save refund of ${rupees(this.amount())}` : 'Save refund'));

  static open(forms: FormWindow, expense: Expense): Observable<Expense | undefined> {
    return forms.open<RefundSheet, Expense, Expense>(RefundSheet, { data: expense, label: 'Refund' });
  }

  protected set(part: 'whole' | 'half'): void {
    this.write(part === 'whole' ? this.full : paise(this.full / 2));
  }

  protected other(): void {
    if (this.part() !== 'other') this.write(null);
    this.field().type();
  }

  private write(amount: number | null): void {
    this.form.controls.amount.setValue(String(amount ?? ''));
    this.form.controls.amount.markAsDirty();
  }

  protected error(field: 'amount' | 'date'): string {
    return this.popup.error(this.form.controls[field], field === 'amount' ? { most: 'More than this expense', ...AMOUNT_WORDS } : { else: 'Choose a day' });
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const input = { amount: this.amount(), date: this.form.getRawValue().date };
    this.asked(paise(this.full - input.amount), () =>
      this.popup.send(this.expenses.setRefund(this.expense.id, input, skipErrorSnackbar()), this.form, (e) => {
        this.events.notifyChanged();
        this.notification.success('Refund saved');
        this.popup.finish(e);
      }),
    );
  }

  protected remove(): void {
    const was = this.expense.refund!;
    this.asked(this.full, () =>
      this.popup.send(this.expenses.removeRefund(this.expense.id, skipErrorSnackbar()), this.form, (e) => {
        this.events.notifyChanged();
        this.popup.close(e);
        this.notification
          .undo('Refund removed')
          .pipe(switchMap(() => this.expenses.setRefund(this.expense.id, was)))
          .subscribe(() => {
            this.events.notifyChanged();
            this.notification.success('Refund is back');
          });
      }),
    );
  }

  /** R31: what it does to a month that is closed is said first. */
  private asked(amount: number, then: () => void): void {
    const { date, categoryId, amount: before } = this.expense;
    const counted = !this.group.isExcluded(categoryId);
    const lines = closedMonthEffects({ date, amount: before, counted }, { date, amount, counted }, currentMonth(), this.auth.userMe()?.group?.planStartMonth);
    if (!lines.length) return then();
    ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: lines.join('\n\n'), confirmText: 'Save anyway', destructive: false })
      .pipe(filter(Boolean))
      .subscribe(then);
  }
}
