import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Observable, catchError, map, of, switchMap, throwError } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { ChoiceTile } from '../../../shared/components/choice-tiles/choice-tiles';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ExpenseSaver } from '../../../shared/components/expense-form/expense-saver.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Upcoming, UpcomingDoneInput, UpcomingDoneResult, UpcomingOutcome } from '../../../shared/models';
import { closedMonthName, closedMonthSavingsEffect } from '../../../shared/utils/closed-month';
import { currentMonth, dayLabel, todayIso } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { applyServerErrors } from '../../../shared/utils/server-errors';

/** What happened, or 'reload' = someone else changed or finished it meanwhile. */
export type MarkDoneResult = UpcomingDoneResult | 'reload';

/**
 * "Mark done" (R87 AC2–AC3, design §47.4): Add to Expenses · Add, not counted · Don't add · Skip this time. v18.2 (R89
 * AC11): the same bill in Plan › Regular → "Already in Regular" first and chosen, or it would count twice; v19.7 (R105 AC5): with
 * the amount paid, when it wasn't the planned one. It stays open
 * while saving, so the salary / possible-duplicate questions come on top and nothing typed is lost.
 * v24.0 look: R119, design §78.5.
 */
@Component({
  selector: 'app-mark-done-sheet',
  standalone: false,
  templateUrl: './mark-done-sheet.html',
  styleUrl: './mark-done-sheet.scss',
})
export class MarkDoneSheet {
  private readonly upcoming = inject(UpcomingService);
  private readonly saver = inject(ExpenseSaver);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly group = inject(GroupService);
  protected readonly popup = formPopup<MarkDoneResult>();
  protected readonly item = popupData<Upcoming>();

  protected readonly me = inject(AuthService).userMe()?.user.id ?? '';
  protected readonly outcome = signal<UpcomingOutcome>(this.item.regular ? 'regular' : 'added');
  protected readonly adds = computed(() => this.outcome() === 'added' || this.outcome() === 'not_counted');

  /** R105 AC5: this month's row in Plan › Regular that gets the amount paid; null = nothing to ask. */
  protected readonly planned = this.plannedRow();
  protected readonly asksPlanned = computed(() => this.outcome() === 'regular' && !!this.planned);

  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });

  /** "Add, not counted" only while the group leaves a category out of totals (R42, R43 AC1) and this isn't in it already. */
  protected readonly options = computed<{ value: UpcomingOutcome; label: string; sub: string }[]>(() => {
    const excluded = this.group.excludedCategoryId();
    const name = this.categories().find((c) => c.id === excluded)?.name ?? 'the not-counted category';
    const isExcluded = !!excluded && excluded === this.item.categoryId;
    return [
      ...(this.item.regular ? [{ value: 'regular' as const, label: 'Already in Regular', sub: this.regularSub(this.item.regular) }] : []),
      { value: 'added', label: 'Add to Expenses', sub: isExcluded ? `Not counted in totals: it is in ${name}` : 'Counts in totals and limits' },
      ...(excluded && !isExcluded ? [{ value: 'not_counted' as const, label: 'Add, not counted', sub: `Saved under ${name}` }] : []),
      { value: 'not_added', label: "Don't add", sub: 'Only mark it done' },
      { value: 'skipped', label: 'Skip this time', sub: this.item.repeat === 'none' ? 'Not paid' : 'Not paid; the next one is still added' },
    ];
  });

  protected readonly saveLabel = computed(() =>
    this.adds() ? 'Mark done and add' : this.outcome() === 'skipped' ? 'Skip this time' : 'Mark done',
  );

  protected readonly form = inject(FormBuilder).nonNullable.group({
    amount: [String(this.item.amount), amountSum],
    date: [todayIso(), Validators.required],
    userId: [this.me, Validators.required],
  });

  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly amount = computed(() => amountOf(this.value().amount));
  protected readonly date = computed(() => dayLabel(this.value().date));
  protected readonly payer = computed(() => this.group.members().find((m) => m.id === this.value().userId));
  protected readonly payerTiles = computed<ChoiceTile[]>(() =>
    this.group.members().map((m) => ({ id: m.id, label: m.id === this.me ? 'You' : m.name, userId: m.id, userName: m.name })),
  );

  static open(forms: FormWindow, item: Upcoming): Observable<MarkDoneResult | undefined> {
    return forms.open<MarkDoneSheet, Upcoming, MarkDoneResult>(MarkDoneSheet, { data: item, label: `Mark ${item.title} done` });
  }

  private plannedRow(): { name: string; amount: number; month: string; monthName: string } | null {
    const r = this.item.regular;
    if (!r?.canTick || r.paid || r.amount === undefined || !r.month) return null;
    return { name: r.name, amount: r.amount, month: r.month, monthName: closedMonthName(r.month, currentMonth()) };
  }

  protected usePlanned(): void {
    this.form.controls.amount.setValue(String(this.planned!.amount));
  }

  private regularSub({ name, canTick, paid }: NonNullable<Upcoming['regular']>): string {
    if (paid) return `Not added to Expenses. ${name} is marked paid in Plan already`;
    return canTick
      ? `Marks ${name} paid in Plan. Not added to Expenses, so it isn't counted twice`
      : `Not added to Expenses. Mark ${name} paid in Plan when that month starts`;
  }

  protected error(field: 'amount' | 'date' | 'userId'): string {
    const words = { amount: AMOUNT_WORDS, date: { else: 'Choose a day' }, userId: { else: 'Choose who paid' } };
    return this.adds() || this.asksPlanned() ? this.popup.error(this.form.controls[field], words[field]) : '';
  }

  /** @param confirmed true once the person said "Save anyway" for a closed month (R31). */
  protected save(confirmed = false): void {
    const outcome = this.outcome();
    const planned = this.asksPlanned() ? this.planned : null;
    const valid = this.popup.check(this.form);
    if (!valid && (this.adds() || (planned && this.form.controls.amount.invalid))) return;
    const { date, userId } = this.form.getRawValue();
    const amount = this.amount() ?? 0;
    // R31: another amount in a month that is over changes its savings → ask first.
    const effect = planned && closedMonthSavingsEffect(planned.month, planned.amount - amount, currentMonth());
    if (effect && !confirmed) {
      ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: effect, confirmText: 'Save anyway', destructive: false })
        .subscribe((ok) => ok && this.save(true));
      return;
    }
    const input: UpcomingDoneInput = this.adds()
      ? { outcome, expense: { amount, date, userId } }
      : { outcome, ...(planned && { regularAmount: amount }) };
    this.popup.saving.set(true);
    this.send(input).subscribe({
      next: (result) => {
        if (result) this.popup.finish(result);
        else this.popup.saving.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.popup.saving.set(false);
        if (applyServerErrors(this.form, this.unprefixed(err))) return;
        this.notification.error(errorMessage(err));
        // Marked done or deleted by someone else meanwhile → show the list as it is now.
        if (err.status === 404 || err.status === 409) this.popup.close('reload');
      },
    });
  }

  /** Sends it; a question from the server (salary, possible duplicate) is asked and then tried again. Cancel → null. */
  private send(input: UpcomingDoneInput): Observable<UpcomingDoneResult | null> {
    return this.upcoming.done(this.item.id, input, skipErrorSnackbar()).pipe(
      catchError((err: HttpErrorResponse) => {
        const question = this.saver.ask409(err);
        if (!question || !input.expense) return throwError(() => err);
        const expense = input.expense;
        return question.pipe(switchMap((answer) => (answer ? this.send({ ...input, expense: { ...expense, ...answer } }) : of(null))));
      }),
    );
  }

  /** The API's names are nested ("expense.amount"); the form's aren't. */
  private unprefixed(err: HttpErrorResponse): HttpErrorResponse {
    const errors = Object.fromEntries(
      Object.entries((err.error?.errors ?? {}) as Record<string, string>).map(([k, v]) => [k.replace(/^expense\.|^regularA/, (m) => (m === 'regularA' ? 'a' : '')), v]),
    );
    return new HttpErrorResponse({ error: { ...err.error, errors }, status: err.status });
  }
}
