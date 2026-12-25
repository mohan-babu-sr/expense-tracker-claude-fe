import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { EMPTY, Observable, Subject, catchError, distinctUntilChanged, filter, map, merge, startWith, switchMap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { BudgetService } from '../../../core/services/budget.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { BudgetSummary, Transfer, TransferInput } from '../../../shared/models';
import { closedMonthTransferEffect } from '../../../shared/utils/closed-month';
import { currentMonth, monthToDate, todayIso } from '../../../shared/utils/date.utils';
import { inrExact } from '../../../shared/utils/money';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { maxAmount, twoDecimals } from '../../../shared/utils/validators';

export interface TransferSheetData {
  /** The Budgets page's month and its numbers. */
  month: string;
  summary: BudgetSummary;
  /** Change this one; without it a new one is recorded. */
  transfer?: Transfer;
}

interface PersonChoice {
  id: string;
  name: string;
  disabled: boolean;
}

/**
 * Record, change or delete a transfer (v19.0, R98, design §57.2): I got / I gave, the other person, amount, date, note, and what both
 * have left before → after. Bottom sheet on the phone, dialog elsewhere. Closes with true when something changed.
 */
@Component({
  selector: 'app-transfer-sheet',
  standalone: false,
  templateUrl: './transfer-sheet.html',
  styleUrl: './transfer-sheet.scss',
})
export class TransferSheet {
  private readonly budgets = inject(BudgetService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly dialogRef = inject<MatDialogRef<TransferSheet, boolean>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<TransferSheet, boolean>>(MatBottomSheetRef, { optional: true });
  private readonly data = (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA)) as TransferSheetData;

  protected readonly existing = this.data.transfer;
  private readonly me = inject(AuthService).userMe()!.user;
  protected readonly saving = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    got: [this.existing ? this.existing.to.id === this.me.id : true],
    otherId: [this.existing ? this.otherOf(this.existing).id : '', Validators.required],
    amount: [(this.existing?.amount ?? null) as number | null, [Validators.required, Validators.min(0.01), maxAmount, twoDecimals]],
    // From an earlier month's page: that month's last day, or the money would land in another month than the one on screen.
    date: [this.existing?.date ?? this.lastDayShown(), Validators.required],
    note: [this.existing?.note ?? '', Validators.maxLength(100)],
  });
  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });

  protected readonly got = computed(() => this.value().got);
  private readonly month = computed(() => this.value().date.slice(0, 7));
  protected readonly monthName = computed(() => new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(monthToDate(this.month())));

  /** v19.2 (R100 AC4): the last save got no answer, so it may be stored already; the next Save looks first. */
  private readonly unsure = signal(false);
  private readonly fresh = new Subject<{ month: string; summary: BudgetSummary }>();

  /** The numbers of the chosen date's month: the page's own, or loaded. */
  private readonly loaded = toSignal(
    merge(this.fresh, this.form.controls.date.valueChanges.pipe(
      startWith(this.form.controls.date.value),
      map((d) => d.slice(0, 7)),
      distinctUntilChanged(),
      switchMap((month) =>
        this.budgets.getStatus(month).pipe(
          map((summary) => ({ month, summary })),
          catchError(() => EMPTY), // message shown by the interceptor; the form works without the preview
        ),
      ),
    )),
    { initialValue: { month: this.data.month, summary: this.data.summary } },
  );
  private readonly summary = computed(() => (this.loaded().month === this.month() ? this.loaded().summary : null));

  /** Everyone else in the group; without a limit they can't be picked (AC4). An existing transfer keeps its person. */
  protected readonly people = computed<PersonChoice[]>(() => {
    const kept = this.existing && this.otherOf(this.existing);
    const list = this.data.summary.members
      .filter((m) => m.user.id !== this.me.id && !m.left)
      .map((m) => ({ id: m.user.id, name: m.user.name, disabled: m.baseLimit === null && m.user.id !== kept?.id }));
    return kept && !list.some((p) => p.id === kept.id) ? [...list, { ...kept, disabled: false }] : list;
  });
  private readonly other = computed(() => this.people().find((p) => p.id === this.value().otherId) ?? null);

  private readonly amount = computed(() => {
    const n = Number(this.value().amount);
    return this.value().amount !== null && n > 0 ? Math.round(n * 100) / 100 : 0;
  });
  protected readonly amountText = computed(() => (this.amount() ? inrExact(this.amount()) : ''));

  /** What both have left without and with this transfer, the receiver first. A person without a limit has no line. */
  protected readonly effect = computed(() => {
    const summary = this.summary();
    const other = this.other();
    const amount = this.amount();
    if (!summary || !other || !amount) return [];
    const now = this.existing;
    const receiver = this.got() ? this.me.id : other.id;
    return [receiver, receiver === this.me.id ? other.id : this.me.id].flatMap((id) => {
      const m = summary.members.find((x) => x.user.id === id);
      if (!m || m.balance === null) return [];
      // An existing one is already in this month's numbers: take it out first.
      const counted = now && now.date.slice(0, 7) === this.month() ? (now.to.id === id ? now.amount : now.from.id === id ? -now.amount : 0) : 0;
      const before = m.balance - counted;
      const gets = id === receiver;
      return [{ id, name: m.user.name, label: id === this.me.id ? 'You' : m.user.name, gets, before, after: before + (gets ? amount : -amount) }];
    });
  });

  /** AC7: a warning, not a stop. */
  protected readonly short = computed(() => {
    const giver = this.effect().find((e) => !e.gets);
    if (!giver || giver.after >= 0) return null;
    return `This is more than ${giver.id === this.me.id ? 'you have' : `${giver.name} has`} left in ${this.monthName()}. You can still save it.`;
  });
  protected readonly duplicate = computed(() => {
    const { otherId, date } = this.value();
    const [from, to] = this.got() ? [otherId, this.me.id] : [this.me.id, otherId];
    return !!this.summary()?.transfers.some(
      (t) => t.id !== this.existing?.id && t.from.id === from && t.to.id === to && t.amount === this.amount() && t.date === date,
    );
  });

  /** Opens it; true when something was saved or deleted. */
  static open(popups: ResponsiveDialogService, data: TransferSheetData): Observable<true> {
    return popups
      .open<TransferSheet, TransferSheetData, boolean>(TransferSheet, {
        data,
        label: data.transfer ? 'Transfer' : 'Record transfer',
        labelledBy: 'transfer-title',
        width: '520px',
        autoFocus: 'dialog',
        sheetAutoFocus: 'dialog',
      })
      .pipe(filter((changed): changed is true => changed === true));
  }

  private otherOf(t: Transfer): { id: string; name: string } {
    return t.from.id === this.me.id ? t.to : t.from;
  }

  private lastDayShown(): string {
    if (this.data.month >= currentMonth()) return todayIso();
    const first = monthToDate(this.data.month);
    return `${this.data.month}-${new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()}`;
  }

  protected amountError(): string {
    const e = this.form.controls.amount.errors ?? {};
    if (e['server']) return e['server'];
    if (e['required']) return 'Amount is required';
    if (e['tooLarge']) return 'Amount is too large';
    return e['decimals'] ? 'Use at most 2 decimals (paise)' : 'Amount must be greater than 0';
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) return;
    if (this.unsure()) return this.lookFirst();
    const { got, otherId, date, note } = this.form.getRawValue();
    const input: TransferInput = {
      fromId: got ? otherId : this.me.id,
      toId: got ? this.me.id : otherId,
      amount: this.amount(),
      date,
      note: note.trim() || null,
    };
    const name = this.other()!.name;
    this.confirmClosed(input, 'Save anyway', () => {
      const request = this.existing
        ? this.budgets.updateTransfer(this.existing.id, input, skipErrorSnackbar())
        : this.budgets.addTransfer(input, skipErrorSnackbar());
      this.send(request, this.existing ? 'Transfer changed' : `Saved · ${name} gets a notification`);
    });
  }

  /** Reads the month again: the same transfer is there → the warning shows and the next Save is the person's choice; else save. */
  private lookFirst(): void {
    const month = this.month();
    this.busy(true);
    this.budgets.getStatus(month).subscribe({
      next: (summary) => {
        this.busy(false);
        this.unsure.set(false);
        this.fresh.next({ month, summary });
        if (this.duplicate()) this.notification.error('This transfer was already saved.');
        else this.save();
      },
      error: () => this.busy(false), // message shown by the interceptor
    });
  }

  protected remove(): void {
    const t = this.existing;
    if (!t || this.saving()) return;
    const closed = closedMonthTransferEffect(t, null, currentMonth(), this.nameOf);
    ConfirmDialog.open(this.dialog, {
      title: 'Delete this transfer?',
      message: [`${inrExact(t.amount)} from ${this.nameOf(t.from.id)} to ${this.nameOf(t.to.id)}.`, ...closed].join(' '),
    })
      .pipe(filter(Boolean))
      .subscribe(() => this.send(this.budgets.deleteTransfer(t.id, skipErrorSnackbar()), 'Transfer deleted'));
  }

  private readonly nameOf = (id: string): string => (id === this.me.id ? 'you' : (this.people().find((p) => p.id === id)?.name ?? 'someone'));

  /** AC8: a month that is over asks first. */
  private confirmClosed(input: TransferInput, confirmText: string, next: () => void): void {
    const lines = closedMonthTransferEffect(this.existing ?? null, input, currentMonth(), this.nameOf);
    if (!lines.length) return next();
    ConfirmDialog.open(this.dialog, { title: 'Change a closed month?', message: lines.join(' '), confirmText, destructive: false })
      .pipe(filter(Boolean))
      .subscribe(next);
  }

  private send(request: Observable<unknown>, message: string): void {
    this.busy(true);
    request.subscribe({
      next: () => {
        this.busy(false);
        this.notification.success(message);
        this.close(true);
      },
      error: (err: HttpErrorResponse) => {
        this.busy(false);
        const shown = applyServerErrors(this.form, err) && !err.error?.errors?.otherId;
        if (!shown) this.notification.error(errorMessage(err));
        if (!this.existing && (err.status === 0 || err.status >= 500)) this.unsure.set(true);
        if (err.status === 404) this.close(true); // the other person deleted it meanwhile → show the list as it is now
      },
    });
  }

  private busy(on: boolean): void {
    this.saving.set(on);
    if (this.dialogRef) this.dialogRef.disableClose = on;
    if (this.sheetRef) this.sheetRef.disableClose = on;
  }

  protected close(changed = this.unsure()): void {
    this.dialogRef?.close(changed);
    this.sheetRef?.dismiss(changed);
  }
}
