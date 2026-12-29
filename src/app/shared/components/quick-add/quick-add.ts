import { Router } from '@angular/router';
import { formatCurrency } from '@angular/common';
import { Component, DestroyRef, ElementRef, computed, effect, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { Observable, catchError, debounceTime, distinctUntilChanged, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { LabelService } from '../../../core/services/label.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { Category, Expense, PaymentMethod } from '../../models';
import { applyKey, evaluateAmount, normaliseExpression } from '../../utils/amount-expression';
import { topCategories } from '../../utils/top-categories';
import { monthToDate, todayIso } from '../../utils/date.utils';
import { maxAmount, twoDecimals } from '../../utils/validators';
import { PadKey } from '../amount-pad/amount-pad';
import { CategoryPickerService } from '../category-picker/category-picker.service';
import { ExpensePrefill } from '../expense-form/expense-form';
import { ExpenseSaver } from '../expense-form/expense-saver.service';
import { lockWhileSaving } from '../../utils/lock-while-saving';

export interface QuickAddData {
  /** R17 AC3 v10: my salary for this `YYYY-MM` is missing → the salary section shows above the pad. */
  salaryMonth?: string;
}

/** How Quick Add closed: the saved expense, or "More details" with everything typed so far (R53 AC3). */
export type QuickAddResult = Expense | { details: ExpensePrefill; categories: Category[]; salarySaved: boolean } | undefined;

/** R53 AC1: the category row holds this many before "More". */
const CATEGORY_CHIPS = 4; // R69 AC1 (v16.4): 4 tiles + More fill one row

/**
 * Quick Add on the phone (v14.2, R53, design §25.7): amount first with the app's own pad and sums, my most used
 * categories as chips, date and Paid by chips, an optional merchant, and "Save ₹165". Everything else is one tap
 * away in "More details" (the full form, with these values). The steps after Save are the form's (ExpenseSaver).
 */
@Component({
  selector: 'app-quick-add',
  standalone: false,
  templateUrl: './quick-add.html',
  styleUrl: './quick-add.scss',
})
export class QuickAdd {
  private readonly data = inject<QuickAddData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<QuickAdd, QuickAddResult>>(MatDialogRef);
  private readonly expenseService = inject(ExpenseService);
  private readonly saver = inject(ExpenseSaver);
  private readonly picker = inject(CategoryPickerService);
  private readonly notification = inject(NotificationService);
  private readonly planService = inject(PlanService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly group = inject(GroupService);
  private readonly router = inject(Router);

  private readonly me = inject(AuthService).userMe()?.user.id ?? '';
  protected readonly today = new Date();
  protected readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] as Category[] });
  protected readonly excludedId = this.group.excludedCategoryId;
  protected readonly members = this.group.members;

  // ---- Amount (R53 AC2) ----------------------------------------------------------------------------------------
  protected readonly expr = signal('');
  protected readonly result = computed(() => evaluateAmount(this.expr()));
  protected readonly hasOperator = computed(() => {
    const r = this.result();
    return r.kind === 'ok' && r.hasOperator;
  });
  protected readonly resultMessage = computed(() => {
    const r = this.result();
    return r.kind === 'invalid' ? r.message : '';
  });
  protected readonly amount = computed(() => {
    const r = this.result();
    return r.kind === 'ok' ? r.value : null;
  });
  /**
   * "₹165" for "= ₹165" and "Save ₹165". Not the inrCurrency pipe: privacy mode (R48 AC2) never hides what I'm
   * typing, and this is just my sum.
   */
  protected readonly amountText = computed(() => {
    const value = this.amount();
    if (value === null) return '';
    return formatCurrency(value, 'en-IN', '₹', 'INR', Number.isInteger(value) ? '1.0-0' : '1.2-2');
  });
  /** R53 AC5: the field takes the system keyboard only after "Use keyboard" (inputmode="none" until then). */
  protected readonly useKeyboard = signal(false);
  private readonly amountInput = viewChild.required<ElementRef<HTMLInputElement>>('amountInput');

  protected pad(key: PadKey): void {
    if (key === 'clear') this.expr.set('');
    else if (key === 'back') this.expr.update((e) => e.slice(0, -1));
    else this.expr.update((e) => applyKey(e, key));
  }

  /** Typed or pasted into the field (hardware / system keyboard): keep only what the pad could have typed. */
  protected typed(input: HTMLInputElement): void {
    const clean = normaliseExpression(input.value);
    this.expr.set(clean);
    if (input.value !== clean) input.value = clean;
  }

  protected keyboard(): void {
    this.useKeyboard.set(true);
    const input = this.amountInput().nativeElement;
    input.blur(); // inputmode only counts when the field gets focus again
    setTimeout(() => input.focus());
  }

  // ---- Category (R53 AC1, R54) ---------------------------------------------------------------------------------
  protected readonly categoryId = signal<string | null>(null);
  private readonly recentIds = signal<string[]>([]);
  private readonly hinted = signal<{ categoryId: string; merchant: string } | null>(null);

  /** My most used first; topped up A–Z so a new member still gets a full row; the chosen one always in it. */
  protected readonly chips = computed<Category[]>(() =>
    topCategories(this.categories(), this.categoryId(), this.recentIds(), this.excludedId(), CATEGORY_CHIPS),
  );
  protected readonly isNotCounted = computed(() => !!this.categoryId() && this.categoryId() === this.excludedId());
  protected readonly categoryHint = computed(() => {
    const h = this.hinted();
    return h && h.categoryId === this.categoryId() ? `From your last ${h.merchant} expense` : '';
  });

  protected chooseCategory(id: string): void {
    this.categoryId.set(id);
  }

  protected moreCategories(origin: HTMLElement): void {
    this.picker
      .open(
        { categories: this.categories, selectedId: this.categoryId(), recentIds: this.recentIds, excludedId: this.excludedId() },
        new ElementRef(origin),
      )
      .subscribe((id) => id && this.categoryId.set(id));
  }

  // ---- Date and Paid by chips ----------------------------------------------------------------------------------
  /** T205: ISO date from <app-date-choice> (Today · Yesterday · 📅). */
  protected readonly date = new FormControl(todayIso(), { nonNullable: true });
  private readonly dateValue = toSignal(this.date.valueChanges, { initialValue: this.date.value });

  // ---- Running trip (v22.0, R114 AC4) ------------------------------------------------------------------------------
  private readonly labels = inject(LabelService);
  protected readonly trip = computed(() => this.labels.tripOn(this.dateValue()));
  /** Never on by itself; another trip or no trip on the new date → off. */
  protected readonly tripOn = linkedSignal({ source: () => this.trip()?.id, computation: () => false });
  private labelIds(): string[] {
    return this.tripOn() ? [this.trip()!.id] : [];
  }

  protected readonly userId = signal(this.me);
  protected readonly payerLabel = computed(() =>
    this.userId() === this.me ? 'You' : (this.members().find((m) => m.id === this.userId())?.name ?? 'Someone'),
  );

  // ---- Merchant (R1 AC1a) + smart category (R33 AC1) -----------------------------------------------------------
  // T204: the shop is required (blank spaces don't count). v17.1 (R76 AC6): not marked with "*" — Save asks for it.
  protected readonly merchant = new FormControl('', {
    nonNullable: true,
    // Not Validators.required: Material would mark the field with "*" (and aria-required) from that validator alone.
    validators: [(c) => (String(c.value ?? '').trim() ? null : { required: true }), Validators.maxLength(50)],
  });
  protected readonly merchantOptions$: Observable<string[]> = this.merchant.valueChanges.pipe(
    startWith(''),
    debounceTime(300),
    distinctUntilChanged(),
    switchMap((q) => this.expenseService.merchants(q.trim()).pipe(catchError(() => of([])))),
    takeUntilDestroyed(this.destroyRef),
  );
  private lastHintMerchant = '';

  protected suggestCategory(): void {
    const merchant = this.merchant.value.trim();
    if (!merchant || this.categoryId() || merchant.toLowerCase() === this.lastHintMerchant) return;
    this.lastHintMerchant = merchant.toLowerCase();
    this.expenseService
      .hints(merchant)
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((h) => {
        if (!h?.categoryId || this.categoryId() || !this.categories().some((c) => c.id === h.categoryId)) return;
        this.categoryId.set(h.categoryId);
        this.hinted.set({ categoryId: h.categoryId, merchant });
      });
  }

  /** R33 AC2: my last payment method — not shown here, saved with the expense (More details shows it). */
  private readonly paymentMethod = signal<PaymentMethod | null>(null);

  // ---- Salary first (R17 AC3 v10) — same rules as the form ----------------------------------------------------
  protected readonly salaryMonth = this.data.salaryMonth;
  protected readonly salaryMonthLabel = this.salaryMonth
    ? new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(monthToDate(this.salaryMonth))
    : '';
  private readonly salarySaved = signal(false);
  protected readonly previousSalary = signal<number | null>(null);
  protected readonly salary = new FormControl<number | null>(null);
  protected readonly showSalary = computed(
    () =>
      !!this.salaryMonth &&
      !this.salarySaved() &&
      this.userId() === this.me &&
      this.dateValue().slice(0, 7) === this.salaryMonth,
  );
  private readonly salaryStatus = toSignal(this.salary.statusChanges, { initialValue: this.salary.status });

  protected useLastMonthSalary(): void {
    const amount = this.previousSalary();
    if (amount === null) return;
    this.salary.setValue(amount);
    this.salary.markAsTouched();
  }

  protected salaryError(): string {
    const e = this.salary.errors;
    if (!e) return '';
    if (e['server']) return e['server'];
    if (e['required']) return 'Salary is required — enter 0 if there was no income';
    if (e['min']) return 'Salary cannot be negative';
    if (e['decimals']) return 'Use at most 2 decimals (paise)';
    if (e['tooLarge']) return 'Amount is too large (max ₹100 crore)';
    return 'Enter a valid amount';
  }

  // ---- Save ----------------------------------------------------------------------------------------------------
  protected readonly saving = signal(false);
  protected readonly canSave = computed(
    () =>
      this.amount() !== null &&
      !!this.categoryId() &&
      !this.saving() &&
      (!this.showSalary() || this.salaryStatus() === 'VALID'),
  );

  constructor() {
    lockWhileSaving(this.saving);
    this.labels.refresh().subscribe({ error: () => undefined }); // a trip somebody just made
    this.expenseService
      .hints()
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((h) => {
        this.recentIds.set(h?.recentCategoryIds ?? []);
        this.paymentMethod.set(h?.paymentMethod ?? null);
      });
    if (this.salaryMonth && this.me) {
      this.planService
        .previousSalary(this.me, this.salaryMonth)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((amount) => this.previousSalary.set(amount));
    }
    // A hidden salary field must not block Save.
    effect(() => {
      this.salary.setValidators(this.showSalary() ? [Validators.required, Validators.min(0), twoDecimals, maxAmount] : null);
      this.salary.updateValueAndValidity();
    });
  }

  protected save(): void {
    if (!this.canSave()) {
      this.salary.markAsTouched();
      return;
    }
    // v17.1 (R76 AC6): the shop is asked for when Save is tapped without one ("Shop is required").
    if (this.merchant.invalid) {
      this.merchant.markAsTouched();
      return;
    }
    this.saving.set(true);
    this.saver
      .save(
        {
          amount: this.amount()!,
          categoryId: this.categoryId()!,
          date: this.date.value,
          merchant: this.merchant.value.trim() || null,
          note: null,
          paymentMethod: this.paymentMethod(),
          userId: this.userId(),
          ...(this.tripOn() && { labelIds: this.labelIds() }),
        },
        {
          salaryFirst: this.showSalary()
            ? { userId: this.me, month: this.salaryMonth!, amount: Number(this.salary.value) }
            : undefined,
          onSalarySaved: () => this.salarySaved.set(true),
          notCounted: this.isNotCounted(),
        },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((outcome) => {
        this.saving.set(false);
        if (outcome.status === 'saved') {
          this.dialogRef.close(outcome.expense);
        } else if (outcome.status === 'failed') {
          if (outcome.fieldErrors['salary']) {
            this.salary.setErrors({ server: outcome.fieldErrors['salary'] });
            this.salary.markAsTouched();
          } else {
            if (outcome.fieldErrors['labelIds']) this.labels.refresh().subscribe({ error: () => undefined }); // deleted meanwhile: the button goes
            // Few fields here (no note, no payment) — the first message says what's wrong.
            this.notification.error(Object.values(outcome.fieldErrors)[0] ?? outcome.message);
          }
        }
      });
  }

  /** R55 AC1: close (nothing saved) and open the Add several page. */
  protected addSeveral(): void {
    this.dialogRef.close();
    void this.router.navigate(['/expenses/add-several']);
  }

  protected moreDetails(): void {
    this.dialogRef.close({
      details: {
        amount: this.amount() ?? undefined,
        categoryId: this.categoryId() ?? undefined,
        merchant: this.merchant.value.trim() || null,
        paymentMethod: this.paymentMethod(),
        date: this.date.value,
        userId: this.userId(),
        labelIds: this.labelIds(),
      },
      categories: this.categories(),
      salarySaved: this.salarySaved(),
    });
  }

  protected close(): void {
    this.dialogRef.close();
  }

  /** Full screen, sliding up like the form (R38 AC5; still under reduced motion). */
  static open(dialog: MatDialog, data: QuickAddData = {}): Observable<QuickAddResult> {
    const config: MatDialogConfig<QuickAddData> = {
      data,
      width: '100vw',
      maxWidth: '100vw',
      height: '100dvh',
      panelClass: ['full-screen-dialog', 'slide-up-dialog'],
      enterAnimationDuration: '0ms',
      ariaLabel: 'Add expense',
      autoFocus: '#quick-amount', // the amount field — inputmode="none", so no keyboard pops up over the pad
    };
    return dialog.open<QuickAdd, QuickAddData, QuickAddResult>(QuickAdd, config).afterClosed();
  }
}

/** Narrowing helper for AddExpenseFlow. */
export function isMoreDetails(r: QuickAddResult): r is Exclude<QuickAddResult, Expense | undefined> {
  return !!r && 'details' in r;
}
