import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { EMPTY, Observable, Subject, catchError, distinctUntilChanged, filter, map, merge, startWith, switchMap } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { BudgetService } from '../../../core/services/budget.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ChoiceTile } from '../../../shared/components/choice-tiles/choice-tiles';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { BudgetSummary, Transfer, TransferInput } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { closedMonthTransferEffect } from '../../../shared/utils/closed-month';
import { currentMonth, dayLabel, monthToDate, todayIso } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { inrExact } from '../../../shared/utils/money';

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
 * have left before → after (v24.0 look: R119). Closes with true when something changed.
 */
@Component({
  selector: 'app-transfer-sheet',
  standalone: false,
  templateUrl: './transfer-sheet.html',
})
export class TransferSheet {
  private readonly budgets = inject(BudgetService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly base = formPopup<boolean>();
  /** Closed without an answer to the last save: the page looks whether it is there. */
  protected readonly popup = { ...this.base, close: (changed = this.unsure()) => this.base.close(changed) };
  private readonly data = popupData<TransferSheetData>();

  protected readonly existing = this.data.transfer;
  private readonly me = inject(AuthService).userMe()!.user;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    got: [this.existing ? this.existing.to.id === this.me.id : true],
    otherId: [this.existing ? this.otherOf(this.existing).id : '', Validators.required],
    amount: [String(this.existing?.amount ?? ''), amountSum],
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
  protected readonly other = computed(() => this.people().find((p) => p.id === this.value().otherId) ?? null);

  private readonly amount = computed(() => amountOf(this.value().amount) ?? 0);
  protected readonly saveLabel = computed(() => (this.amount() && !this.existing ? `Save ${rupees(this.amount())}` : 'Save'));
  protected readonly date = computed(() => dayLabel(this.value().date));
  protected readonly peopleTiles = computed<ChoiceTile[]>(() =>
    this.people().map((p) => ({ id: p.id, label: p.name, userId: p.id, userName: p.name, off: p.disabled, sub: p.disabled ? 'no limit' : undefined })),
  );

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
      return [{ id, name: m.user.name, label: id === this.me.id ? 'Your limit left' : `${m.user.name}’s limit left`, gets, before, after: before + (gets ? amount : -amount) }];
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
  static open(forms: FormWindow, data: TransferSheetData): Observable<true> {
    return forms
      .open<TransferSheet, TransferSheetData, boolean>(TransferSheet, {
        data,
        label: data.transfer ? 'Transfer' : 'Record transfer',
        start: data.transfer ? undefined : 'amount',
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

  protected error(field: 'otherId' | 'amount' | 'date' | 'note'): string {
    const words = { otherId: { else: 'Choose who' }, amount: AMOUNT_WORDS, date: { else: 'Choose a day' }, note: { else: 'At most 100 characters' } };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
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
    this.popup.saving.set(true);
    this.budgets.getStatus(month).subscribe({
      next: (summary) => {
        this.popup.saving.set(false);
        this.unsure.set(false);
        this.fresh.next({ month, summary });
        if (this.duplicate()) this.notification.error('This transfer was already saved.');
        else this.save();
      },
      error: () => this.popup.saving.set(false), // message shown by the interceptor
    });
  }

  protected remove(): void {
    const t = this.existing;
    if (!t) return;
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
    this.popup.send(
      request,
      this.form,
      () => {
        this.notification.success(message);
        this.popup.finish(true);
      },
      (err) => {
        if (!this.existing && (err.status === 0 || err.status >= 500)) this.unsure.set(true);
        if (err.status === 404) setTimeout(() => this.popup.close(true)); // the other person deleted it meanwhile → show the list as it is now
      },
    );
  }
}
