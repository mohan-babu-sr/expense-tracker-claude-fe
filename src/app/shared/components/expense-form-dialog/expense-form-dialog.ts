import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, finalize, of, startWith, switchMap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { PAYMENT_METHODS } from '../../constants';
import { DuplicateMatch, Expense, ExpenseInput, ExpenseUser, PaymentMethod } from '../../models';
import { InrCurrencyPipe } from '../../pipes/inr-currency.pipe';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { currentMonth, fromIsoDate, monthToDate, toIsoDate } from '../../utils/date.utils';
import { SalaryDialog } from '../salary-dialog/salary-dialog';
import { twoDecimals } from '../../utils/validators';
import { closedMonthEffects } from '../../utils/closed-month';
import { haptic } from '../../utils/motion';

export interface ExpenseFormData {
  /** Present = edit mode (R3); absent = add (R1). */
  expense?: Expense;
  /**
   * Add only (R17 AC3 v10, design §18.3): the signed-in member has no salary for this `YYYY-MM` yet → the form
   * shows a salary section and saves the salary before the expense.
   */
  salaryMonth?: string;
  /** Add only (R14 AC7 v10, design §18.4): starting values, e.g. from an Upcoming item just marked done. */
  prefill?: ExpensePrefill;
}

/**
 * "Priya added ₹1,200.00 · Swiggy today at 10:42 am." (R30 AC2) — the merchant, or the category when there's
 * none; "today" / "yesterday" / "3 Dec" from the user's local date.
 */
export function duplicateMessage(m: DuplicateMatch, now = new Date()): string {
  const what = [new InrCurrencyPipe().transform(m.amount), m.merchant || m.categoryName].filter(Boolean).join(' · ');
  if (!m.createdAt) return `${m.userName} already added ${what}.`;
  const at = new Date(m.createdAt);
  const dayKey = (d: Date) => toIsoDate(d);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day =
    dayKey(at) === dayKey(now)
      ? 'today'
      : dayKey(at) === dayKey(yesterday)
        ? 'yesterday'
        : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(at);
  const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(at);
  return `${m.userName} added ${what} ${day} at ${time}.`;
}

/**
 * Starting values for a new expense — nothing is saved until the user presses Save.
 * Upcoming → Record expense (R14 AC7) and Add again (R33 AC4). Date is always today, spender always me.
 */
export interface ExpensePrefill {
  amount?: number;
  categoryId?: string;
  note?: string | null;
  merchant?: string | null;
  paymentMethod?: PaymentMethod | null;
}

/** R33 AC3: the phone's quick amounts under the number. */
export const QUICK_AMOUNTS = [50, 100, 200, 500] as const;

/**
 * Add / edit expense form (R1, R3) — shared because Dashboard AND Expenses open it.
 * Open with the static helper so laptop gets a dialog and mobile a full-screen sheet (R1 AC4):
 *
 *   ExpenseFormDialog.open(dialog, isMobile, { expense }).subscribe(saved => …)
 */
@Component({
  selector: 'app-expense-form-dialog',
  standalone: false,
  templateUrl: './expense-form-dialog.html',
  styleUrl: './expense-form-dialog.scss',
})
export class ExpenseFormDialog {
  private readonly data = inject<ExpenseFormData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<ExpenseFormDialog, Expense>>(MatDialogRef);
  private readonly expenseService = inject(ExpenseService);
  private readonly notification = inject(NotificationService);
  private readonly expenseEvents = inject(ExpenseEventsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  /** Laptop vs phone — only decides which element gets the first focus (R1 AC5). */
  protected readonly layout = inject(LayoutService);

  protected readonly isEdit = !!this.data.expense;
  private readonly auth = inject(AuthService);
  /** R23 AC2: someone else's expense opens as "Expense details" — every field disabled, Close only. */
  protected readonly readOnly = this.isEdit && !this.auth.isMine(this.data.expense);
  protected readonly ownerName = this.data.expense?.user?.name ?? 'its member';
  protected readonly saving = signal(false);
  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly today = new Date();
  protected readonly categories = toSignal(inject(CategoryService).getAll(), { initialValue: [] });

  /**
   * "Spent by" choices (R13 AC9): the group's active members. When editing an expense of someone who
   * is no longer an active member (disabled / moved), they're kept as an option so the field isn't
   * blank — the server accepts an unchanged member.
   */
  private readonly members = inject(GroupService).members;
  /** R42 AC7 (v12): the not-counted category (null = none / setting off) — picker badge, hint, snackbar. */
  protected readonly excludedId = inject(GroupService).excludedCategoryId;
  protected readonly userOptions = computed<ExpenseUser[]>(() => {
    const list: ExpenseUser[] = this.members().map(({ id, name }) => ({ id, name }));
    const own = this.data.expense?.user;
    return own && !list.some((u) => u.id === own.id) ? [...list, own] : list;
  });
  /** New expenses default to the signed-in member (R12 v2). */
  private readonly defaultUserId = this.auth.userMe()?.user.id ?? '';

  /** R14 AC7 v10: pre-filled values for a new expense (ignored when editing). */
  private readonly prefill = this.data.expense ? undefined : this.data.prefill;

  protected readonly form = inject(FormBuilder).group({
    amount: [
      this.data.expense?.amount ?? this.prefill?.amount ?? (null as number | null),
      [Validators.required, Validators.min(0.01), twoDecimals],
    ],
    categoryId: [this.data.expense?.categoryId ?? this.prefill?.categoryId ?? '', Validators.required],
    date: [this.data.expense ? fromIsoDate(this.data.expense.date) : new Date(), Validators.required],
    merchant: [this.data.expense?.merchant ?? this.prefill?.merchant ?? '', Validators.maxLength(50)],
    note: [this.data.expense?.note ?? this.prefill?.note?.slice(0, 200) ?? '', Validators.maxLength(200)],
    paymentMethod: [
      (this.data.expense?.paymentMethod ?? this.prefill?.paymentMethod ?? null) as PaymentMethod | null,
    ],
    // Required; same name as the API field, so 400 field errors map onto it directly.
    userId: [this.data.expense?.userId ?? this.defaultUserId, Validators.required],
    // R17 AC3 v10: my salary for `data.salaryMonth`. Validators only while the section shows (effect below).
    salary: [null as number | null],
  });

  // ---- Salary section (R17 AC3 v10, design §18.3) ----------------------------------------------------------
  private readonly planService = inject(PlanService);
  protected readonly salaryMonth = this.isEdit ? undefined : this.data.salaryMonth;
  protected readonly salaryMonthLabel = this.salaryMonth
    ? new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(monthToDate(this.salaryMonth))
    : '';
  /** Set once the salary is stored — the section never comes back in this form. */
  private readonly salarySaved = signal(false);
  /** My previous month's salary for "Same as last month" — NEVER rendered until the button is tapped (R22). */
  protected readonly previousSalary = signal<number | null>(null);
  private readonly userIdValue = toSignal(this.form.controls.userId.valueChanges, {
    initialValue: this.form.controls.userId.value,
  });
  private readonly dateValue = toSignal(this.form.controls.date.valueChanges, {
    initialValue: this.form.controls.date.value,
  });
  /**
   * Only while the expense is mine and dated in that month — the server asks for the SPENDER's salary for the
   * expense's month; any other combination goes through the 409 → salary dialog path as before.
   */
  protected readonly showSalary = computed(() => {
    const date = this.dateValue();
    return (
      !!this.salaryMonth &&
      !this.salarySaved() &&
      this.userIdValue() === this.defaultUserId &&
      !!date &&
      toIsoDate(date).slice(0, 7) === this.salaryMonth
    );
  });

  constructor() {
    if (this.readOnly) this.form.disable();
    if (!this.isEdit) this.fillPaymentMethod();
    if (this.salaryMonth && this.defaultUserId) {
      this.planService
        .previousSalary(this.defaultUserId, this.salaryMonth)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((amount) => this.previousSalary.set(amount));
    }
    // A hidden salary field must not block Save.
    effect(() => {
      const salary = this.form.controls.salary;
      salary.setValidators(this.showSalary() ? [Validators.required, Validators.min(0), twoDecimals] : null);
      salary.updateValueAndValidity();
    });
  }

  // ---- Quick amounts (R33 AC3): phone, Add only --------------------------------------------------------------
  protected readonly quickAmounts = QUICK_AMOUNTS;
  protected readonly showQuickAmounts = computed(() => !this.isEdit && this.layout.isMobile());
  protected readonly amountValue = toSignal(this.form.controls.amount.valueChanges, {
    initialValue: this.form.controls.amount.value,
  });

  protected setQuickAmount(amount: number): void {
    const control = this.form.controls.amount;
    control.setValue(amount);
    control.markAsDirty();
    control.markAsTouched();
  }

  // ---- Smart fill on Add (R33 AC1–AC2, design §19.2) --------------------------------------------------------
  /** Category that was filled in from the merchant, and the merchant's name for the hint. */
  private readonly hinted = signal<{ categoryId: string; merchant: string } | null>(null);
  /** "From your last Swiggy expense" — only while the category is still the one we filled in. */
  protected readonly categoryHint = computed(() => {
    const h = this.hinted();
    return h && h.categoryId === this.categoryIdValue() ? `From your last ${h.merchant} expense` : '';
  });
  private lastHintMerchant = '';

  /** Add only: start with my last payment method, unless one is already there (prefill / user). */
  private fillPaymentMethod(): void {
    this.expenseService
      .hints()
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((h) => {
        const pm = this.form.controls.paymentMethod;
        if (h?.paymentMethod && !pm.value && pm.pristine) pm.setValue(h.paymentMethod);
      });
  }

  /** Merchant picked from the list or typed and left: fill the category if it's still empty (Add only). */
  protected suggestCategory(): void {
    const merchant = (this.form.controls.merchant.value ?? '').trim();
    if (this.isEdit || this.readOnly || !merchant || this.form.controls.categoryId.value) return;
    if (merchant.toLowerCase() === this.lastHintMerchant) return; // same name again (blur after picking)
    this.lastHintMerchant = merchant.toLowerCase();
    this.expenseService
      .hints(merchant)
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((h) => {
        const category = this.form.controls.categoryId;
        if (!h?.categoryId || category.value || !this.categories().some((c) => c.id === h.categoryId)) return;
        category.setValue(h.categoryId);
        this.hinted.set({ categoryId: h.categoryId, merchant });
      });
  }

  /** "Same as last month": fills the field (the amount appears only now — R22 privacy). */
  protected useLastMonthSalary(): void {
    const amount = this.previousSalary();
    if (amount === null) return;
    this.form.controls.salary.setValue(amount);
    this.form.controls.salary.markAsTouched();
  }

  /** Chip shown in the closed category select. */
  private readonly categoryIdValue = toSignal(this.form.controls.categoryId.valueChanges, {
    initialValue: this.form.controls.categoryId.value,
  });
  protected readonly isNotCounted = computed(() => !!this.excludedId() && this.categoryIdValue() === this.excludedId());
  protected readonly selectedCategory = computed(() =>
    this.categories().find((c) => c.id === this.categoryIdValue()),
  );

  /**
   * Merchant suggestions (R1 AC1a): wait 300ms after typing stops, skip repeats, and
   * switchMap cancels the previous request if the user keeps typing.
   */
  protected readonly merchantOptions$: Observable<string[]> = this.form.controls.merchant.valueChanges.pipe(
    startWith(this.form.controls.merchant.value ?? ''),
    debounceTime(300),
    distinctUntilChanged(),
    switchMap((q) => this.expenseService.merchants((q ?? '').trim()).pipe(catchError(() => of([])))),
    takeUntilDestroyed(this.destroyRef),
  );

  /**
   * "Add expense" with the salary-first rule (R17 AC3, design §12.5): if the signed-in member has no salary for
   * the current month yet, ask for it first, then open the form. Cancelling the salary step adds nothing.
   * If the check itself fails (offline, server waking up) the form just opens — the server still enforces the rule.
   */
  static openAdd(
    dialog: MatDialog,
    isMobile: boolean,
    plan: PlanService,
    me: { id: string; name: string } | null,
    prefill?: ExpensePrefill,
  ): Observable<Expense | undefined> {
    // Bug fix (T85, design §12.5): the salary check below can take seconds (first request of the day, server
    // waking). A second tap meanwhile used to start a second check → TWO forms stacked (invisible on the phone,
    // full-screen) → saving both added the expense twice. One Add flow at a time: extra taps are ignored until
    // the form (or the salary step) is closed.
    if (ExpenseFormDialog.addInProgress) return of(undefined);
    ExpenseFormDialog.addInProgress = true;
    return ExpenseFormDialog.addFlow(dialog, isMobile, plan, me, prefill).pipe(
      finalize(() => (ExpenseFormDialog.addInProgress = false)),
    );
  }

  /** True from an Add tap until its form / salary step closes (shared by every Add button). */
  private static addInProgress = false;

  private static addFlow(
    dialog: MatDialog,
    isMobile: boolean,
    plan: PlanService,
    me: { id: string; name: string } | null,
    prefill?: ExpensePrefill,
  ): Observable<Expense | undefined> {
    if (!me) return ExpenseFormDialog.open(dialog, isMobile, { prefill });
    const month = currentMonth();
    // v10 (R17 AC3, design §18.3): a missing salary no longer opens a separate dialog first — the form opens
    // straight away with a salary section at the top.
    return plan.isSalaryMissing(me.id, month).pipe(
      catchError(() => of(false)),
      switchMap((missing) =>
        ExpenseFormDialog.open(dialog, isMobile, { prefill, ...(missing ? { salaryMonth: month } : {}) }),
      ),
    );
  }

  /**
   * Laptop: 720px dialog — wide enough for the 2-column grid (R1 AC5 v8.3; was 520px, one column).
   * Mobile: full-screen (R1 AC4, design §5). Emits the saved expense.
   */
  static open(dialog: MatDialog, isMobile: boolean, data: ExpenseFormData = {}): Observable<Expense | undefined> {
    const config: MatDialogConfig<ExpenseFormData> = isMobile
      ? {
          data,
          width: '100vw',
          maxWidth: '100vw',
          height: '100dvh',
          panelClass: ['full-screen-dialog', 'slide-up-dialog'], // R38 AC5: slides up (styles.scss)
          enterAnimationDuration: '0ms', // Material's own scale-in would fight the slide
        }
      : { data, width: '720px', maxWidth: 'calc(100vw - 32px)' };
    return dialog
      .open<ExpenseFormDialog, ExpenseFormData, Expense>(ExpenseFormDialog, { ...config, autoFocus: 'first-tabbable' })
      .afterClosed();
  }

  protected error(field: keyof typeof this.form.controls): string {
    const e = this.form.controls[field].errors;
    if (!e) return '';
    if (e['server']) return e['server'];
    switch (field) {
      case 'amount':
        if (e['required']) return 'Amount is required';
        if (e['min']) return 'Amount must be greater than 0';
        if (e['decimals']) return 'Use at most 2 decimals (paise)';
        return 'Enter a valid amount';
      case 'categoryId':
        return 'Choose a category';
      case 'date':
        if (e['matDatepickerMax']) return 'Date cannot be in the future';
        if (e['matDatepickerParse']) return 'Enter a date as dd/mm/yyyy';
        return 'Date is required';
      case 'merchant':
        return 'At most 50 characters';
      case 'note':
        return 'At most 200 characters';
      case 'userId':
        return 'Choose who spent it';
      case 'salary':
        if (e['required']) return 'Salary is required — enter 0 if there was no income';
        if (e['min']) return 'Salary cannot be negative';
        if (e['decimals']) return 'Use at most 2 decimals (paise)';
        return 'Enter a valid amount';
      default:
        return 'Invalid value';
    }
  }

  private askSalaryThenSave(userId: string, month: string, reason: string): void {
    const user = this.userOptions().find((u) => u.id === userId) ?? { id: userId, name: 'This member' };
    SalaryDialog.open(this.dialog, { user, month, amount: null, isMe: userId === this.defaultUserId, reason })
      .pipe(filter(Boolean))
      .subscribe(() => this.save(true)); // a closed-month change was already confirmed (or none)
  }

  /** @param closedMonthConfirmed true once the user said "Save anyway" (R31) — don't ask twice. */
  protected save(closedMonthConfirmed = false): void {
    if (this.readOnly) return;
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const input: ExpenseInput = {
      amount: Number(v.amount),
      categoryId: v.categoryId!,
      date: toIsoDate(v.date!),
      merchant: v.merchant?.trim() || null,
      note: v.note?.trim() || null,
      paymentMethod: v.paymentMethod || null,
      userId: v.userId!,
    };

    // R31 (design §18.6): an edit that changes the amount or month of a closed month asks first.
    // (Adding into a closed month never asks — recording a forgotten expense is normal, R31 AC4.)
    const old = this.data.expense;
    if (old && !closedMonthConfirmed) {
      const lines = closedMonthEffects(
        { date: old.date, amount: old.amount },
        { date: input.date, amount: input.amount },
        currentMonth(),
        this.auth.userMe()?.group?.planStartMonth,
      );
      if (lines.length) {
        ConfirmDialog.open(this.dialog, {
          title: 'Change a closed month?',
          message: lines.join('\n\n'),
          confirmText: 'Save anyway',
          destructive: false,
        })
          .pipe(filter(Boolean))
          .subscribe(() => this.save(true));
        return;
      }
    }

    this.saving.set(true);
    // R17 AC3 v10: salary first, then the expense — the server refuses the expense without it.
    if (this.showSalary()) {
      this.planService
        .setSalary(this.defaultUserId, this.salaryMonth!, Number(v.salary), skipErrorSnackbar())
        .subscribe({
          next: () => {
            this.salarySaved.set(true); // section hides; PlanService now knows the salary (no more asking)
            this.saveExpense(input);
          },
          error: (err: HttpErrorResponse) => {
            this.saving.set(false);
            // The salary API's field is `amount` — show its message under the salary field.
            const message: string | undefined = err.error?.errors?.amount;
            if (message) {
              this.form.controls.salary.setErrors({ server: message });
              this.form.controls.salary.markAsTouched();
            } else {
              this.notification.error(errorMessage(err));
            }
          },
        });
      return;
    }
    this.saveExpense(input);
  }

  private saveExpense(input: ExpenseInput): void {
    this.saving.set(true);
    const request = this.data.expense
      ? this.expenseService.update(this.data.expense.id, input, skipErrorSnackbar())
      : this.expenseService.create(input, skipErrorSnackbar());

    request.subscribe({
      next: (saved) => {
        // R1 AC3; R42 AC7: say it when the expense won't count, so nobody wonders why totals didn't move.
        const message = this.isEdit ? 'Expense updated' : 'Expense added';
        this.notification.success(this.isNotCounted() ? `${message} · not counted in totals` : message);
        haptic(); // R38 AC4
        if (!this.isEdit) this.expenseEvents.notifyAdded(saved); // v5: pages refresh, whichever Add was used
        this.dialogRef.close(saved);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        // R17 AC3: the chosen member has no salary for that month (e.g. another member, or last month's date)
        // → ask for it right here, then save again. The form keeps its values.
        if (err.status === 409 && err.error?.code === 'SALARY_REQUIRED') {
          this.askSalaryThenSave(err.error.userId, err.error.month, err.error.message);
          return;
        }
        // R30: someone already recorded this → "Add anyway?" (Cancel keeps the form and its values).
        if (err.status === 409 && err.error?.code === 'POSSIBLE_DUPLICATE') {
          ConfirmDialog.open(this.dialog, {
            title: 'Possible duplicate',
            message: duplicateMessage(err.error.match as DuplicateMatch),
            confirmText: 'Add anyway',
            cancelText: 'Cancel',
            destructive: false,
          })
            .pipe(filter(Boolean))
            .subscribe(() => this.saveExpense({ ...input, allowDuplicate: true }));
          return;
        }
        // Server validation (400) → show each message under its field (NFR3); otherwise snackbar.
        const fieldErrors: Record<string, string> | undefined = err.error?.errors;
        let mapped = false;
        for (const [field, message] of Object.entries(fieldErrors ?? {})) {
          const control = this.form.get(field);
          if (control) {
            control.setErrors({ server: message });
            control.markAsTouched();
            mapped = true;
          }
        }
        if (!mapped) this.notification.error(errorMessage(err));
      },
    });
  }
}
