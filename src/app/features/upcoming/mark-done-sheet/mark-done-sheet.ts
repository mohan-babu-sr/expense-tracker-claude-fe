import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, catchError, of, switchMap, throwError } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ExpenseSaver } from '../../../shared/components/expense-form/expense-saver.service';
import { Upcoming, UpcomingDoneInput, UpcomingDoneResult, UpcomingOutcome } from '../../../shared/models';
import { closedMonthName, closedMonthSavingsEffect } from '../../../shared/utils/closed-month';
import { currentMonth, todayIso } from '../../../shared/utils/date.utils';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { maxAmount, twoDecimals } from '../../../shared/utils/validators';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/** What happened, or 'reload' = someone else changed or finished it meanwhile. */
export type MarkDoneResult = UpcomingDoneResult | 'reload';

/**
 * "Mark done" (R87 AC2–AC3, design §47.4): Add to Expenses · Add, not counted · Don't add · Skip this time. v18.2 (R89
 * AC11): the same bill in Plan › Regular → "Already in Regular" first and chosen, or it would count twice; v19.7 (R105 AC5): with
 * the amount paid, when it wasn't the planned one. It stays open
 * while saving, so the salary / possible-duplicate questions come on top and nothing typed is lost.
 * Bottom sheet on the phone, dialog elsewhere (the house opener).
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
  private readonly dialogRef = inject<MatDialogRef<MarkDoneSheet, MarkDoneResult>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<MarkDoneSheet, MarkDoneResult>>(MatBottomSheetRef, { optional: true });
  protected readonly item = (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA)) as Upcoming;

  protected readonly me = inject(AuthService).userMe()?.user.id ?? '';
  protected readonly members = this.group.members;
  protected readonly saving = signal(false);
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
    amount: [this.item.amount as number | null, [Validators.required, Validators.min(0.01), maxAmount, twoDecimals]],
    date: [todayIso(), Validators.required],
    userId: [this.me, Validators.required],
  });

  static open(popups: ResponsiveDialogService, item: Upcoming): Observable<MarkDoneResult | undefined> {
    return popups.open<MarkDoneSheet, Upcoming, MarkDoneResult>(MarkDoneSheet, {
      data: item,
      label: `Mark ${item.title} done`,
      labelledBy: 'mark-done-title',
      width: '480px',
      autoFocus: 'first-tabbable',
    });
  }

  private plannedRow(): { name: string; amount: number; month: string; monthName: string } | null {
    const r = this.item.regular;
    if (!r?.canTick || r.paid || r.amount === undefined || !r.month) return null;
    return { name: r.name, amount: r.amount, month: r.month, monthName: closedMonthName(r.month, currentMonth()) };
  }

  protected usePlanned(): void {
    this.form.controls.amount.setValue(this.planned!.amount);
  }

  private regularSub({ name, canTick, paid }: NonNullable<Upcoming['regular']>): string {
    if (paid) return `Not added to Expenses. ${name} is marked paid in Plan already`;
    return canTick
      ? `Marks ${name} paid in Plan. Not added to Expenses, so it isn't counted twice`
      : `Not added to Expenses. Mark ${name} paid in Plan when that month starts`;
  }

  protected amountError(): string {
    const e = this.form.controls.amount.errors ?? {};
    if (e['server']) return e['server'];
    if (e['required']) return 'Amount is required';
    if (e['tooLarge']) return 'Too large';
    return e['decimals'] ? 'Use at most 2 decimals' : 'More than 0';
  }

  /** @param confirmed true once the person said "Save anyway" for a closed month (R31). */
  protected save(confirmed = false): void {
    if (this.saving()) return;
    const outcome = this.outcome();
    const planned = this.asksPlanned() ? this.planned : null;
    if (this.adds() ? this.form.invalid : planned && this.form.controls.amount.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { amount, date, userId } = this.form.getRawValue();
    // R31: another amount in a month that is over changes its savings → ask first.
    const effect = planned && closedMonthSavingsEffect(planned.month, planned.amount - Number(amount), currentMonth());
    if (effect && !confirmed) {
      ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: effect, confirmText: 'Save anyway', destructive: false })
        .subscribe((ok) => ok && this.save(true));
      return;
    }
    const input: UpcomingDoneInput = this.adds()
      ? { outcome, expense: { amount: Number(amount), date, userId } }
      : { outcome, ...(planned && { regularAmount: Number(amount) }) };
    this.busy(true);
    this.send(input).subscribe({
      next: (result) => {
        this.busy(false);
        if (result) this.close(result);
      },
      error: (err: HttpErrorResponse) => {
        this.busy(false);
        if (applyServerErrors(this.form, this.unprefixed(err))) return;
        this.notification.error(errorMessage(err));
        // Marked done or deleted by someone else meanwhile → show the list as it is now.
        if (err.status === 404 || err.status === 409) this.close('reload');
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

  /** While it is saved the sheet can't be closed: the payment would be done without the list, or Undo, showing it. */
  private busy(on: boolean): void {
    this.saving.set(on);
    if (this.dialogRef) this.dialogRef.disableClose = on;
    if (this.sheetRef) this.sheetRef.disableClose = on;
  }

  protected close(result?: MarkDoneResult): void {
    this.dialogRef?.close(result);
    this.sheetRef?.dismiss(result);
  }
}
