import { formatCurrency } from '@angular/common';
import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, finalize, of, startWith, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { LabelService } from '../../../core/services/label.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { PAYMENT_METHODS } from '../../constants';
import { Category, Expense, ExpenseInput, ExpenseUser, PaymentMethod } from '../../models';
import { LabelSaver } from '../label-picker/label-saver.service';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { currentMonth, monthToDate, todayIso } from '../../utils/date.utils';
import { maxAmount, twoDecimals } from '../../utils/validators';
import { amountOf, amountSum, expenseErrorMessage, isoDateNotFuture } from '../../utils/expense-validators';
import { evaluateAmount, normaliseExpression } from '../../utils/amount-expression';
import { topCategories } from '../../utils/top-categories';
import { CategoryPickerService } from '../category-picker/category-picker.service';
import { closedMonthEffects } from '../../utils/closed-month';
import { ExpenseSaver } from './expense-saver.service';

// Kept importable from here (it moved to its own file in v14.2 so ExpenseSaver can use it too).
export { duplicateMessage } from './duplicate-message';

export interface ExpenseFormData {
  /** Present = edit mode (R3); absent = add (R1). */
  expense?: Expense;
  /**
   * v17.1 (R76 AC2, design §36.1): the opened expense offers "Add again" (and "Delete" when it can be changed) —
   * the phone / tablet rows have no ⋮ any more. Set by `ExpenseFormDialog.openExisting`.
   */
  openedActions?: boolean;
  /**
   * Add only (R17 AC3 v10, design §18.3): the signed-in member has no salary for this `YYYY-MM` yet → the form
   * shows a salary section and saves the salary before the expense.
   */
  salaryMonth?: string;
  /** Add only (R14 AC7 v10, design §18.4): starting values, e.g. from an Upcoming item just marked done. */
  prefill?: ExpensePrefill;
  /** v21.1 (R53 AC3): already loaded by Quick Add, so the chosen category shows at once; none → the form loads them. */
  categories?: Category[];
}


/**
 * Starting values for a new expense — nothing is saved until the user presses Save.
 * Upcoming → Record expense (R14 AC7) and Add again (R33 AC4): date today, spender me (no `date` / `userId`).
 * Quick Add's "More details" (R53 AC3, v14.2) passes everything typed so far, date and Paid by included.
 */
export interface ExpensePrefill {
  amount?: number;
  categoryId?: string;
  note?: string | null;
  merchant?: string | null;
  paymentMethod?: PaymentMethod | null;
  /** `YYYY-MM-DD`; default today. */
  date?: string;
  /** Paid by; default me. */
  userId?: string;
  /** v22.0 (R114 AC4). */
  labelIds?: string[];
}

/** R33 AC3: the phone's quick amounts under the number. */
export const QUICK_AMOUNTS = [50, 100, 200, 500] as const;

/** v16.8 (R73 AC3): category tiles on the tablet / laptop form — 5 + More fill one row of 6. */
const CATEGORY_TILES = 5;

/**
 * Add / edit expense form (R1, R3) — the form itself, without a window around it (v14.2, T192, design §25.10).
 * The dialog (ExpenseFormDialog) is a thin shell around it; the laptop detail panel (R57) and Quick Add's
 * "More details" (R53) use the same component, so the rules live in one place.
 *
 * `data` is read once, when the form starts (ngOnInit) — to show another expense, create a new form.
 * Emits `saved` with the stored expense, `cancelled` on ✕ / Cancel / Close.
 */
@Component({
  selector: 'app-expense-form',
  standalone: false,
  templateUrl: './expense-form.html',
  styleUrl: './expense-form.scss',
})
export class ExpenseFormComponent implements OnInit {
  readonly data = input<ExpenseFormData>({});
  readonly saved = output<Expense>();
  readonly cancelled = output<void>();
  /** v19.2 (R100 AC3): saving right now — the window around it must not close. */
  readonly busy = output<boolean>();
  /** v17.1 (R76 AC2): only with `data.openedActions`. */
  readonly addAgain = output<Expense>();
  readonly deleteRequested = output<Expense>();

  private readonly expenseService = inject(ExpenseService);
  private readonly notification = inject(NotificationService);
  private readonly saver = inject(ExpenseSaver);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  /** Laptop vs phone — only decides which element gets the first focus (R1 AC5). */
  protected readonly layout = inject(LayoutService);
  /** v16.8 (R73 AC2–AC4): tablet + laptop get the board's form (tiles, labels above, sums, footer link). */
  protected readonly wide = computed(() => !this.layout.isPhone());
  private readonly router = inject(Router);
  private readonly picker = inject(CategoryPickerService);

  private readonly auth = inject(AuthService);
  // Set once in ngOnInit from `data` (inputs aren't there yet in the constructor).
  protected isEdit = false;
  /** R23 AC2: someone else's expense opens as "Expense details" — every field disabled, Close only. */
  protected readOnly = false;
  /** R23 AC5 (v13.4): "Only Asha can …" or "Locked — Asha is no longer active". */
  protected lockText = '';
  protected readonly saving = signal(false);
  protected readonly paymentMethods = PAYMENT_METHODS;
  private readonly categoryService = inject(CategoryService);
  protected readonly categories = signal<Category[]>([]);

  /**
   * "Paid by" choices (R13 AC9, R1 AC6): the group's active members. When editing an expense of someone who
   * is no longer an active member (disabled / moved), they're kept as an option so the field isn't
   * blank — the server accepts an unchanged member.
   */
  private readonly members = inject(GroupService).members;
  /** R42 AC7 (v12): the not-counted category (null = none / setting off) — picker badge, hint, snackbar. */
  protected readonly excludedId = inject(GroupService).excludedCategoryId;
  protected readonly userOptions = computed<ExpenseUser[]>(() => {
    const list: ExpenseUser[] = this.members().map(({ id, name }) => ({ id, name }));
    const own = this.data().expense?.user;
    return own && !list.some((u) => u.id === own.id) ? [...list, own] : list;
  });
  /** New expenses default to the signed-in member (R12 v2). */
  private readonly defaultUserId = this.auth.userMe()?.user.id ?? '';

  /** Starting values are filled in ngOnInit (`data` isn't there yet); validators live here. */
  protected readonly form = inject(FormBuilder).group({
    // v16.8 (R73 AC2): text, so it can hold a sum ("120+45"); the value saved is the result.
    amount: ['' as string, amountSum],
    categoryId: ['', Validators.required],
    // T205: an ISO date from <app-date-choice> (Today · Yesterday · 📅).
    date: [todayIso(), [Validators.required, isoDateNotFuture]],
    // T204: required — new expenses and edits alike (an old one without a shop needs one before saving).
    merchant: ['' as string | null, [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)]],
    note: ['' as string | null, Validators.maxLength(200)],
    paymentMethod: [null as PaymentMethod | null],
    // Required; same name as the API field, so 400 field errors map onto it directly.
    userId: [this.defaultUserId, Validators.required],
    labelIds: [[] as string[]],
    // R17 AC3 v10: my salary for `data.salaryMonth`. Validators only while the section shows (effect below).
    salary: [null as number | null],
  });

  // ---- Salary section (R17 AC3 v10, design §18.3) ----------------------------------------------------------
  private readonly planService = inject(PlanService);
  protected readonly salaryMonth = computed(() => (this.data().expense ? undefined : this.data().salaryMonth));
  protected readonly salaryMonthLabel = computed(() => {
    const month = this.salaryMonth();
    return month ? new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(monthToDate(month)) : '';
  });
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
      !!this.salaryMonth() &&
      !this.salarySaved() &&
      this.userIdValue() === this.defaultUserId &&
      !!date &&
      date.slice(0, 7) === this.salaryMonth()
    );
  });

  constructor() {
    effect(() => this.busy.emit(this.saving()));
    // A hidden salary field must not block Save.
    effect(() => {
      const salary = this.form.controls.salary;
      salary.setValidators(this.showSalary() ? [Validators.required, Validators.min(0), twoDecimals, maxAmount] : null);
      salary.updateValueAndValidity();
    });
  }

  /** R57 AC3: typed something not saved yet — the detail panel asks "Discard changes?" before moving away. */
  hasUnsavedChanges(): boolean {
    return !this.readOnly && !this.saving() && this.form.dirty;
  }

  ngOnInit(): void {
    const { expense, prefill: given, categories } = this.data();
    if (categories?.length) this.categories.set(categories);
    else this.categoryService.getChoices().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((list) => this.categories.set(list));
    const prefill = expense ? undefined : given; // R14 AC7 v10: pre-filled values only for a new expense
    this.isEdit = !!expense;
    this.readOnly = !!expense && !this.auth.canChange(expense);
    this.lockText = expense ? this.auth.lockText(expense) : '';
    // reset(): the starting values don't count as the user's changes (the form stays pristine).
    this.form.reset({
      amount: String(expense?.amount ?? prefill?.amount ?? ''),
      categoryId: expense?.categoryId ?? prefill?.categoryId ?? '',
      date: expense ? expense.date.slice(0, 10) : (prefill?.date ?? todayIso()),
      merchant: expense?.merchant ?? prefill?.merchant ?? '',
      note: expense?.note ?? prefill?.note?.slice(0, 200) ?? '',
      paymentMethod: expense?.paymentMethod ?? prefill?.paymentMethod ?? null,
      userId: expense?.userId ?? prefill?.userId ?? this.defaultUserId,
      labelIds: expense?.labelIds ?? prefill?.labelIds ?? [],
      salary: null,
    });
    if (this.readOnly) this.form.disable();
    // T204: an old expense saved without a shop says so at once (Save stays off until it has one).
    else if (expense && !expense.merchant?.trim()) this.form.controls.merchant.markAsTouched();
    if (!this.readOnly) this.loadHints();
    const month = this.salaryMonth();
    if (month && this.defaultUserId) {
      this.planService
        .previousSalary(this.defaultUserId, month)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((amount) => this.previousSalary.set(amount));
    }
  }

  // ---- Labels (v22.0, R114) --------------------------------------------------------------------------------
  private readonly labelService = inject(LabelService);
  private readonly labelSaver = inject(LabelSaver);
  protected readonly labelIds = toSignal(this.form.controls.labelIds.valueChanges, { initialValue: [] as string[] | null });
  protected readonly savingLabels = signal(false);

  protected setLabels(ids: string[]): void {
    const control = this.form.controls.labelIds;
    if (this.readOnly) return this.saveLabels(control.value ?? [], ids);
    control.setValue(ids);
    control.markAsDirty();
  }

  /** AC16: somebody else's expense has no Save here, so a change is stored at once, with Undo. */
  private saveLabels(before: string[], after: string[]): void {
    const add = after.filter((x) => !before.includes(x));
    const remove = before.filter((x) => !after.includes(x));
    if (!add.length && !remove.length) return;
    this.savingLabels.set(true);
    this.labelSaver
      .save({ ids: [this.data().expense!.id], add, remove }, () => 'Labels saved')
      .pipe(
        tap(() => this.savingLabels.set(false)),
        finalize(() => this.savingLabels.set(false)),
      )
      .subscribe((what) => this.form.controls.labelIds.setValue(what === 'saved' ? after : before));
  }

  // ---- Quick amounts (R33 AC3): phone, Add only --------------------------------------------------------------
  protected readonly quickAmounts = QUICK_AMOUNTS;
  protected readonly showQuickAmounts = computed(() => !this.data().expense && this.layout.navMode() === 'bar'); // R33 AC3: phone
  protected readonly amountValue = toSignal(this.form.controls.amount.valueChanges, {
    initialValue: this.form.controls.amount.value,
  });

  /** v16.7 (R72 AC2): characters in the amount (min 1, the "0" placeholder) — the field is exactly that wide. */
  protected readonly amountChars = computed(() => String(this.amountValue() ?? '').length || 1);

  /** v16.8 (R73 AC2): the amount's value (null while it can't be read) and "₹165" for "= ₹165" / "Save ₹165". */
  protected readonly amountNumber = computed(() => amountOf(this.amountValue()));
  private readonly amountIsSum = computed(() => {
    const r = evaluateAmount(normaliseExpression(String(this.amountValue() ?? '')));
    return r.kind === 'ok' && r.hasOperator;
  });
  /** Not the inrCurrency pipe: privacy mode (R48 AC2) never hides what I'm typing. */
  protected readonly amountText = computed(() => {
    const value = this.amountNumber();
    if (value === null) return '';
    return formatCurrency(value, 'en-IN', '₹', 'INR', Number.isInteger(value) ? '1.0-0' : '1.2-2');
  });
  protected readonly sumText = computed(() => (this.amountIsSum() ? `= ${this.amountText()}` : ''));

  protected setQuickAmount(amount: number): void {
    const control = this.form.controls.amount;
    control.setValue(String(amount));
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

  /** v14.2 (R54 AC1): the picker's Recent row — my most used categories. */
  protected readonly recentCategoryIds = signal<string[]>([]);

  /**
   * My hints: the Recent row for the category picker (Add and Edit), and on Add my last payment method, unless
   * one is already there (prefill / user).
   */
  private loadHints(): void {
    this.expenseService
      .hints()
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((h) => {
        this.recentCategoryIds.set(h?.recentCategoryIds ?? []);
        const pm = this.form.controls.paymentMethod;
        if (!this.isEdit && h?.paymentMethod && !pm.value && pm.pristine) pm.setValue(h.paymentMethod);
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

  /** The chosen category (the not-counted hint and the smart-fill hint follow it). */
  private readonly categoryIdValue = toSignal(this.form.controls.categoryId.valueChanges, {
    initialValue: this.form.controls.categoryId.value,
  });
  protected readonly isNotCounted = computed(() => !!this.excludedId() && this.categoryIdValue() === this.excludedId());

  // ---- v16.8 (R73 AC3): category tiles (tablet + laptop) ------------------------------------------------------
  protected readonly tiles = computed(() =>
    topCategories(this.categories(), this.categoryIdValue(), this.recentCategoryIds(), this.excludedId(), CATEGORY_TILES),
  );
  /** Roving tabindex: the chosen tile (or the first) is the one Tab stops on. */
  protected readonly tabTileId = computed(() => {
    const chosen = this.categoryIdValue();
    return this.tiles().some((c) => c.id === chosen) ? chosen : (this.tiles()[0]?.id ?? '');
  });

  protected chooseCategory(id: string): void {
    const control = this.form.controls.categoryId;
    if (control.disabled) return;
    control.setValue(id);
    control.markAsDirty();
    control.markAsTouched();
  }

  /** Radio-group keys: ← → ↑ ↓ move and choose (WAI-ARIA radio pattern); Home / End jump. */
  protected tileKey(event: KeyboardEvent, index: number): void {
    const n = this.tiles().length;
    const step: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next: number;
    if (event.key in step) next = (index + step[event.key] + n) % n;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = n - 1;
    else return;
    event.preventDefault();
    const group = (event.currentTarget as HTMLElement).parentElement;
    group?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  /** "More": the category grid (sheet on tablet, panel on laptop — R54). */
  protected moreCategories(origin: HTMLElement): void {
    this.picker
      .open(
        {
          categories: this.categories,
          selectedId: this.categoryIdValue(),
          recentIds: this.recentCategoryIds,
          excludedId: this.excludedId(),
        },
        new ElementRef(origin),
      )
      .subscribe((id) => id && this.chooseCategory(id));
  }

  /** R73 AC4: "Add several instead" — the dialog closes on the way. */
  protected addSeveral(): void {
    this.cancelled.emit();
    void this.router.navigate(['/expenses/add-several']);
  }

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

  protected error(field: Exclude<keyof typeof this.form.controls, 'labelIds'>): string {
    const e = this.form.controls[field].errors;
    if (!e) return '';
    if (field !== 'salary') return expenseErrorMessage(field, e); // v14.2: the same words as Add several
    if (e['server']) return e['server'];
    if (e['required']) return 'Salary is required — enter 0 if there was no income';
    if (e['min']) return 'Salary cannot be negative';
    if (e['decimals']) return 'Use at most 2 decimals (paise)';
    if (e['tooLarge']) return 'Amount is too large (max ₹100 crore)';
    return 'Enter a valid amount';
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
      amount: amountOf(v.amount) ?? NaN, // valid form → always a number
      categoryId: v.categoryId!,
      date: v.date!,
      merchant: v.merchant?.trim() || null,
      note: v.note?.trim() || null,
      paymentMethod: v.paymentMethod || null,
      userId: v.userId!,
      // Only what was changed here: somebody may have put a label on it meanwhile.
      ...((this.isEdit ? this.form.controls.labelIds.dirty : v.labelIds?.length) && { labelIds: v.labelIds! }),
    };

    // R31 (design §18.6): an edit that changes the amount or month of a closed month asks first — v13.3 also a
    // category change into / out of the not-counted one (R42), which moves money too.
    // (Adding into a closed month never asks — recording a forgotten expense is normal, R31 AC4.)
    const old = this.data().expense;
    if (old && !closedMonthConfirmed) {
      const excluded = this.excludedId();
      const lines = closedMonthEffects(
        { date: old.date, amount: old.amount, counted: old.categoryId !== excluded },
        { date: input.date, amount: input.amount, counted: input.categoryId !== excluded },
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
    // v14.2 (T194): the steps after Save live in ExpenseSaver (shared with Quick Add) — salary first (R17 AC3 v10),
    // 409 salary → dialog → again, R30 duplicate question, snackbar, events.
    this.saver
      .save(input, {
        id: this.data().expense?.id,
        salaryFirst: this.showSalary()
          ? { userId: this.defaultUserId, month: this.salaryMonth()!, amount: Number(v.salary) }
          : undefined,
        onSalarySaved: () => this.salarySaved.set(true), // section hides; PlanService now knows the salary
        notCounted: this.isNotCounted(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((outcome) => {
        this.saving.set(false);
        if (outcome.status === 'saved') {
          this.saved.emit(outcome.expense);
        } else if (outcome.status === 'failed') {
          this.showServerErrors(outcome.fieldErrors, outcome.message);
        }
      });
  }

  /** Server validation (400) → each message under its field (NFR3); otherwise a snackbar. */
  private showServerErrors(fieldErrors: Record<string, string>, message: string): void {
    let mapped = false;
    // A label was deleted meanwhile: take it off here, the next Save works.
    if (fieldErrors['labelIds']) {
      const control = this.form.controls.labelIds;
      this.labelService.refresh().subscribe({ next: () => control.setValue(this.labelService.of(control.value ?? []).map((l) => l.id)), error: () => undefined });
      this.notification.error(fieldErrors['labelIds']);
      return;
    }
    for (const [field, text] of Object.entries(fieldErrors)) {
      const control = this.form.get(field);
      if (control) {
        control.setErrors({ server: text });
        control.markAsTouched();
        mapped = true;
      }
    }
    if (!mapped) this.notification.error(message);
  }
}
