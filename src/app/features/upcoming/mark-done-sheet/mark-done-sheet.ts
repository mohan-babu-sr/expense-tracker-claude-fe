import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, catchError, of, switchMap, throwError } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { ExpenseSaver } from '../../../shared/components/expense-form/expense-saver.service';
import { Upcoming, UpcomingDoneInput, UpcomingDoneResult, UpcomingOutcome } from '../../../shared/models';
import { todayIso } from '../../../shared/utils/date.utils';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { twoDecimals } from '../../../shared/utils/validators';

/** What happened, or 'reload' = someone else changed or finished it meanwhile. */
export type MarkDoneResult = UpcomingDoneResult | 'reload';

/**
 * "Mark done" (R87 AC2–AC3, design §47.4): Add to Expenses · Add, not counted · Don't add · Skip this time. v18.2 (R89
 * AC11): the same bill in Plan › Regular → "Already in Regular" first and chosen, or it would count twice. It stays open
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
  private readonly group = inject(GroupService);
  private readonly dialogRef = inject<MatDialogRef<MarkDoneSheet, MarkDoneResult>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<MarkDoneSheet, MarkDoneResult>>(MatBottomSheetRef, { optional: true });
  protected readonly item = (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA)) as Upcoming;

  protected readonly me = inject(AuthService).userMe()?.user.id ?? '';
  protected readonly members = this.group.members;
  protected readonly saving = signal(false);
  protected readonly outcome = signal<UpcomingOutcome>(this.item.regular ? 'regular' : 'added');
  protected readonly adds = computed(() => this.outcome() === 'added' || this.outcome() === 'not_counted');

  private readonly categories = toSignal(inject(CategoryService).getAll(), { initialValue: [] });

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
    amount: [this.item.amount as number | null, [Validators.required, Validators.min(0.01), twoDecimals]],
    date: [todayIso(), Validators.required],
    userId: [this.me, Validators.required],
  });

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean, item: Upcoming): Observable<MarkDoneResult | undefined> {
    return phone
      ? sheet.open<MarkDoneSheet, Upcoming, MarkDoneResult>(MarkDoneSheet, { data: item, ariaLabel: `Mark ${item.title} done` }).afterDismissed()
      : dialog
          .open<MarkDoneSheet, Upcoming, MarkDoneResult>(MarkDoneSheet, {
            data: item,
            width: '480px',
            maxWidth: 'calc(100vw - 32px)',
            ariaLabelledBy: 'mark-done-title',
            autoFocus: 'first-tabbable',
          })
          .afterClosed();
  }

  private regularSub({ name, canTick }: NonNullable<Upcoming['regular']>): string {
    return canTick
      ? `Marks ${name} paid in Plan. Not added to Expenses, so it isn't counted twice`
      : `Not added to Expenses. Mark ${name} paid in Plan when that month starts`;
  }

  protected amountError(): string {
    const e = this.form.controls.amount.errors ?? {};
    if (e['server']) return e['server'];
    if (e['required']) return 'Amount is required';
    return e['decimals'] ? 'Use at most 2 decimals' : 'More than 0';
  }

  protected save(): void {
    if (this.saving()) return;
    const outcome = this.outcome();
    if (this.adds() && this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { amount, date, userId } = this.form.getRawValue();
    this.busy(true);
    this.send(this.adds() ? { outcome, expense: { amount: Number(amount), date, userId } } : { outcome }).subscribe({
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
      Object.entries((err.error?.errors ?? {}) as Record<string, string>).map(([k, v]) => [k.replace(/^expense\./, ''), v]),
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
