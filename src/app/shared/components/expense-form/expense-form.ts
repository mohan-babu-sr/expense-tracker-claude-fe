import { Component, DestroyRef, ElementRef, Injector, OnInit, TemplateRef, afterNextRender, computed, effect, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { catchError, filter, finalize, of, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { CardService } from '../../../core/services/card.service';
import { LabelService } from '../../../core/services/label.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { PAYMENT_METHOD_MAP } from '../../constants';
import { Category, Expense, ExpenseInput, ExpenseRefund, ExpenseUser, PaymentMethod, ShopSuggestion } from '../../models';
import { PadKey } from '../amount-pad/amount-pad';
import { ChoiceTile } from '../choice-tiles/choice-tiles';
import { LabelPickerService } from '../label-picker/label-picker.service';
import { LabelSaver } from '../label-picker/label-saver.service';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { dayLabel, currentMonth, monthToDate, todayIso } from '../../utils/date.utils';
import { maxAmount, twoDecimals } from '../../utils/validators';
import { amountOf, amountSum, expenseErrorMessage, isoDateNotFuture } from '../../utils/expense-validators';
import { rupees } from '../../utils/amount-text';
import { cardDigits, cardName, shortDate } from '../../utils/card-text';
import { Paid, billOf, withOwn } from '../../utils/payment-key';
import { fullPrice, paise, refundDates } from '../../utils/refund';
import { FormWindow } from '../form/form-window';
import { RefundSheet } from '../refund-sheet/refund-sheet';
import { FormAmount } from '../form/form-amount';
import { tickTime } from '../form/form-popup';
import { orderCategories } from '../../utils/order-categories';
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
}

/**
 * Starting values for a new expense — nothing is saved until the user presses Save.
 * Upcoming → Record expense (R14 AC7) and Add again (R33 AC4): date today, spender me (no `date` / `userId`).
 */
export interface ExpensePrefill {
  amount?: number;
  categoryId?: string;
  note?: string | null;
  merchant?: string | null;
  paymentMethod?: PaymentMethod | null;
  cardId?: string | null;
  /** `YYYY-MM-DD`; default today. */
  date?: string;
  /** Paid by; default me. */
  userId?: string;
  /** v22.0 (R114 AC4). */
  labelIds?: string[];
}

/** The list's rows, and the two optional ones. */
export type FormPart = 'shop' | 'category' | 'date' | 'payer' | 'payment' | 'labels' | 'note';

/**
 * Add / edit expense as one list (R1, R3; v23.0, R115, design §74) — the form itself; ExpenseFormDialog is its window.
 * Everything needed is always in sight. A row's choices open in a sheet on the phone and inside the row elsewhere;
 * both show the same template. One form for every way to add or edit, so the rules live in one place.
 *
 * `data` is read once, when the form starts (ngOnInit) — to show another expense, create a new form.
 * Emits `saved` with the stored expense, `cancelled` on ✕ / Close (the window asks first about unsaved changes).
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
  /** v17.1 (R76 AC2): only with `data.openedActions`. */
  readonly addAgain = output<Expense>();
  readonly deleteRequested = output<Expense>();

  private readonly expenseService = inject(ExpenseService);
  private readonly notification = inject(NotificationService);
  private readonly saver = inject(ExpenseSaver);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly sheets = inject(MatBottomSheet);
  private readonly labelPicker = inject(LabelPickerService);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly layout = inject(LayoutService);
  protected readonly phone = this.layout.isPhone;
  protected readonly hasHover = this.layout.hasHover;
  private readonly router = inject(Router);

  private readonly auth = inject(AuthService);
  // Set once in ngOnInit from `data` (inputs aren't there yet in the constructor).
  protected isEdit = false;
  /** R23 AC2: someone else's expense opens as "Expense details" — every field disabled, Close only. */
  protected readOnly = false;
  /** R23 AC5 (v13.4): "Only Asha can …" or "Locked — Asha is no longer active". */
  protected lockText = '';
  readonly saving = signal(false);
  /** Saved: the button is a tick for a moment (v24.0, R119 AC7). */
  protected readonly done = signal(false);
  /** Save was tapped: from now on the rows say what is missing (R115 AC9). */
  private readonly tried = signal(false);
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
    // T205: an ISO date from the date row (Today · Yesterday · 📅).
    date: [todayIso(), [Validators.required, isoDateNotFuture]],
    // T204: required — new expenses and edits alike (an old one without a shop needs one before saving).
    merchant: ['' as string | null, [Validators.required, Validators.pattern(/\S/), Validators.maxLength(50)]],
    note: ['' as string | null, Validators.maxLength(200)],
    // v23.0 (R115 AC3): required here; the server still takes expenses without one (Add several, older apps).
    paymentMethod: [null as PaymentMethod | null, Validators.required],
    // v26.0 (R122): with Card; null = another card.
    cardId: [null as string | null],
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
    const { expense, prefill: given } = this.data();
    this.categoryService.getChoices().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((list) => this.categories.set(list));
    const prefill = expense ? undefined : given; // R14 AC7 v10: pre-filled values only for a new expense
    this.isEdit = !!expense;
    this.readOnly = !!expense && !this.auth.canChange(expense);
    this.lockText = expense ? this.auth.lockText(expense) : '';
    // reset(): the starting values don't count as the user's changes (the form stays pristine).
    this.form.reset({
      // v26.0 (R123): the price; the refund has its own row.
      amount: String(expense ? fullPrice(expense) : (prefill?.amount ?? '')),
      categoryId: expense?.categoryId ?? prefill?.categoryId ?? '',
      date: expense ? expense.date.slice(0, 10) : (prefill?.date ?? todayIso()),
      merchant: expense?.merchant ?? prefill?.merchant ?? '',
      note: expense?.note ?? prefill?.note?.slice(0, 200) ?? '',
      paymentMethod: expense?.paymentMethod ?? prefill?.paymentMethod ?? null,
      cardId: expense ? (expense.card?.id ?? null) : (prefill?.cardId ?? null),
      userId: expense?.userId ?? prefill?.userId ?? this.defaultUserId,
      labelIds: expense?.labelIds ?? prefill?.labelIds ?? [],
      salary: null,
    });
    this.refund.set(expense?.refund ?? null);
    this.cards.loadChoices();
    this.ownCategory = !!this.form.controls.categoryId.value;
    if (this.readOnly) this.form.disable();
    else this.loadHints();
    this.labelService.ensure(this.form.controls.labelIds.value ?? []);
    if (!expense) this.labelService.refresh().subscribe({ error: () => undefined }); // a trip somebody just made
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

  protected readonly chosenLabels = computed(() => this.labelService.of(this.labelIds() ?? []));
  /** On the button: all names; the running trip has its own button beside it. */
  protected readonly otherLabels = computed(() => this.chosenLabels().filter((l) => l.id !== this.trip()?.id));
  protected readonly labelText = computed(() => this.otherLabels().map((l) => l.name).join(', '));
  protected readonly noteValue = toSignal(this.form.controls.note.valueChanges, { initialValue: '' as string | null });

  /** R114 AC4, R115 AC12: on Add, the trip the chosen day lies in, one tap away; never on by itself. */
  protected readonly trip = computed(() => (this.data().expense ? null : this.labelService.tripOn(this.dateValue() ?? '')));
  protected readonly tripOn = computed(() => !!this.trip() && !!this.labelIds()?.includes(this.trip()!.id));
  /** Put on with that button: another day without this trip takes it off again. */
  private tappedTrip: string | null = null;

  protected toggleTrip(): void {
    const id = this.trip()!.id;
    const ids = this.knownLabels();
    // R116 AC3: a label from the trip's own page stays, whatever the date.
    this.tappedTrip = this.tripOn() || this.data().prefill?.labelIds?.includes(id) ? null : id;
    if (!this.tripOn() && ids.length >= 5) return this.notification.error('That’s 5 labels. Take one off first.');
    this.setLabels(this.tripOn() ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  private dropTrip(): void {
    if (!this.tappedTrip || this.trip()?.id === this.tappedTrip) return;
    const ids = (this.labelIds() ?? []).filter((x) => x !== this.tappedTrip);
    this.tappedTrip = null;
    this.setLabels(ids);
  }

  /** Without labels deleted meanwhile; until the list is there, all of them. */
  private knownLabels(): string[] {
    return this.labelService.loaded() ? this.chosenLabels().map((l) => l.id) : (this.labelIds() ?? []);
  }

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

  // ---- Amount (R53 AC2, R115 AC5) ----------------------------------------------------------------------------
  protected readonly amountValue = toSignal(this.form.controls.amount.valueChanges, {
    initialValue: this.form.controls.amount.value,
  });

  /** v16.8 (R73 AC2): the amount's value (null while it can't be read) and "₹165" for "= ₹165" / "Save ₹165". */
  protected readonly amountNumber = computed(() => amountOf(this.amountValue()));
  /** Not the inrCurrency pipe: privacy mode (R48 AC2) never hides what I'm typing. */
  protected readonly amountText = computed(() => (this.amountNumber() === null ? '' : rupees(this.amountNumber()!)));

  /** The phone's number pad is up. The amount itself (sums, commas, size) is `app-form-amount` (v24.0). */
  protected readonly padOpen = signal(false);
  private readonly amount = viewChild.required(FormAmount);
  protected readonly serverAmount = linkedSignal<unknown, string>({ source: this.amountValue, computation: () => '' });

  protected amountFocused(): void {
    if (this.phone() && !this.readOnly) this.padOpen.set(true);
    this.open.set(null);
  }

  protected pad(key: PadKey): void {
    this.amount().press(key);
  }

  protected closePad(): void {
    this.padOpen.set(false);
    this.amount().leave();
  }

  protected amountEnter(): void {
    if (this.phone()) this.closePad();
    else this.save();
  }

  // ---- The rows (R115 AC4, AC7) --------------------------------------------------------------------------------
  /** Tablet, laptop: the one open row (or Label / Note on the left). Phone: only 'shop', while it is typed. */
  protected readonly open = signal<FormPart | null>(null);
  protected readonly date = computed(() => dayLabel(this.dateValue() || todayIso()));
  protected readonly payer = computed(() => this.userOptions().find((u) => u.id === this.userIdValue()));
  protected readonly payerName = computed(() => (this.userIdValue() === this.defaultUserId ? 'You' : (this.payer()?.name ?? '')));
  protected readonly payerTiles = computed<ChoiceTile[]>(() =>
    this.userOptions().map((u) => ({ id: u.id, label: u.id === this.defaultUserId ? 'You' : u.name, userId: u.id, userName: u.name })),
  );
  protected readonly paymentValue = toSignal(this.form.controls.paymentMethod.valueChanges, { initialValue: null });
  protected readonly payment = computed(() => (this.paymentValue() ? PAYMENT_METHOD_MAP[this.paymentValue()!] : null));

  // ---- Which card (v26.0, R122 AC4) ------------------------------------------------------------------------------
  private readonly cards = inject(CardService);
  protected readonly cardId = toSignal(this.form.controls.cardId.valueChanges, { initialValue: null });
  private readonly card = computed(() => (this.paymentValue() === 'Card' && withOwn(this.cards.choices(), this.data().expense?.card).find((c) => c.id === this.cardId())) || null);
  protected readonly mine = computed(() => this.userIdValue() === this.defaultUserId);
  protected readonly paymentText = computed(() => (this.card() ? cardName(this.card()!) : (this.payment()?.label ?? '')));
  protected readonly cardTail = computed(() => (this.card() ? cardDigits(this.card()!) : ''));
  protected readonly billHint = computed(() => {
    const card = this.card();
    return card && (card.closesOn || card.owner) && !this.readOnly ? billOf(card, this.dateValue() || todayIso(), this.mine()) : '';
  });
  /** The one of my latest expense: chosen when Card is tapped. */
  protected readonly lastCard = signal<string | null>(null);

  protected choosePayment({ paymentMethod, cardId, done }: Paid & { done: boolean }): void {
    this.form.controls.cardId.setValue(cardId);
    if (done) return this.choose('paymentMethod', paymentMethod ?? '');
    this.form.controls.paymentMethod.setValue(paymentMethod);
    this.form.controls.paymentMethod.markAsDirty();
  }

  // ---- Refund (v26.0, R123) ----------------------------------------------------------------------------------------
  private readonly forms = inject(FormWindow);
  /** Stored by its own window at once; here it is only taken off the typed price. */
  protected readonly refund = signal<ExpenseRefund | null>(null);
  protected readonly refundText = computed(() => (this.refund() ? `${rupees(this.refund()!.amount)}, ${shortDate(this.refund()!.date)}` : 'Add'));
  /** What is left of the price typed now, as the lists will show it. */
  protected readonly left = computed(() => {
    const refund = this.refund();
    return refund && this.amountNumber() !== null ? { amount: Math.max(0, paise(this.amountNumber()! - refund.amount)), refund, date: this.dateValue()! } : null;
  });
  protected readonly refundDates = refundDates;
  private stored: Expense | null = null;

  protected openRefund(): void {
    if (this.saving()) return;
    this.open.set(null);
    this.padOpen.set(false);
    RefundSheet.open(this.forms, this.stored ?? this.data().expense!)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((e) => {
        this.stored = e;
        this.refund.set(e.refund ?? null);
      });
  }

  private readonly categoryTpl = viewChild.required<TemplateRef<unknown>>('categoryTpl');
  private readonly dateTpl = viewChild.required<TemplateRef<unknown>>('dateTpl');
  private readonly payerTpl = viewChild.required<TemplateRef<unknown>>('payerTpl');
  private readonly paymentTpl = viewChild.required<TemplateRef<unknown>>('paymentTpl');
  private readonly noteTpl = viewChild.required<TemplateRef<unknown>>('noteTpl');
  private sheet?: MatBottomSheetRef<unknown>;

  protected toggle(part: FormPart): void {
    if (this.saving() || this.savingLabels()) return;
    this.padOpen.set(false);
    if (this.phone()) this.openSheet(part);
    else if (this.open() === part) this.close();
    else {
      this.open.set(part);
      this.focusLater(
        part === 'note'
          ? 'textarea'
          : part === 'labels'
            ? this.hasHover()
              ? 'app-label-picker input[type=search]'
              : 'app-label-picker input[type=checkbox]'
            : `[data-part="${part}"] .row__panel :is([role=option][tabindex="0"], .date-panel__day)`,
      );
    }
  }

  private openSheet(part: FormPart): void {
    if (part === 'labels') {
      this.labelPicker.open({ all: this.knownLabels() }).subscribe((r) => this.setLabels(r.on));
      return;
    }
    const sheets = { category: this.categoryTpl, date: this.dateTpl, payer: this.payerTpl, payment: this.paymentTpl, note: this.noteTpl } as const;
    const tpl = sheets[part as keyof typeof sheets]?.();
    if (!tpl) return;
    const names = { category: 'Category', date: 'Date', payer: 'Paid by', payment: 'Payment', note: 'Note' } as const;
    this.sheet = this.sheets.open(tpl, {
      ariaLabel: names[part as keyof typeof names],
      autoFocus: part === 'note' ? 'textarea' : '[role=option][tabindex="0"]',
      panelClass: 'expense-sheet',
    });
  }

  /** Chosen, or Esc: the row (or the sheet) closes and its button has the focus again. */
  protected close(): void {
    if (this.sheet) {
      this.sheet.dismiss();
      this.sheet = undefined;
      return;
    }
    const part = this.open();
    this.open.set(null);
    if (part && part !== 'shop') this.focusLater(`[data-part="${part}"] button`);
  }

  protected shopClosed(): void {
    if (this.open() === 'shop') this.open.set(null);
    this.suggestCategory();
  }

  private focusLater(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  /** Esc: first the open row, then (false) the window. */
  escape(): boolean {
    if (!this.open()) return false;
    this.close();
    return true;
  }

  protected choose(field: 'date' | 'userId' | 'paymentMethod', value: string): void {
    const control = this.form.get(field)!;
    control.setValue(value);
    control.markAsDirty();
    if (field === 'date') this.dropTrip();
    this.close();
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
  /** I chose the category (or it came with the form): never replaced. One the app filled in is (design §74.4). */
  private ownCategory = false;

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
        this.lastCard.set(h?.cardId ?? null);
        if (!this.isEdit && h?.paymentMethod && !pm.value && pm.pristine) {
          if (h.paymentMethod === 'Card') this.form.controls.cardId.setValue(h.cardId ?? null);
          pm.setValue(h.paymentMethod);
        }
      });
  }

  /** Merchant picked from the list or typed and left: fill the category if it's still empty (Add only). */
  protected suggestCategory(): void {
    const merchant = (this.form.controls.merchant.value ?? '').trim();
    if (this.isEdit || this.readOnly || !merchant || this.ownCategory) return;
    if (merchant.toLowerCase() === this.lastHintMerchant) return; // same name again (blur after picking)
    this.lastHintMerchant = merchant.toLowerCase();
    this.expenseService
      .hints(merchant)
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((h) => {
        // Typed on meanwhile, or no such shop yet: leave it.
        if (h?.categoryId && merchant === (this.form.controls.merchant.value ?? '').trim()) this.fillCategory(h.categoryId, merchant);
      });
  }

  /** A suggested shop brings its category along (R115 AC8). */
  protected pickShop(shop: ShopSuggestion): void {
    const control = this.form.controls.merchant;
    control.setValue(shop.name);
    control.markAsDirty();
    this.lastHintMerchant = shop.name.toLowerCase();
    if (!this.isEdit) this.fillCategory(shop.categoryId, shop.name);
  }

  private fillCategory(categoryId: string, merchant: string): void {
    if (this.ownCategory || !this.categories().some((c) => c.id === categoryId)) return;
    this.form.controls.categoryId.setValue(categoryId);
    this.hinted.set({ categoryId, merchant });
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

  protected readonly category = computed(() => this.categories().find((c) => c.id === this.categoryIdValue()) ?? this.data().expense?.category ?? null);
  protected readonly categoryTiles = computed<ChoiceTile[]>(() =>
    orderCategories(this.categories(), this.recentCategoryIds(), this.excludedId()).map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color })),
  );

  protected chooseCategory(id: string): void {
    const control = this.form.controls.categoryId;
    this.ownCategory = true;
    control.setValue(id);
    control.markAsDirty();
    this.close();
  }

  /** R55 AC1: "Add several" — the dialog closes on the way. */
  protected addSeveral(): void {
    this.cancelled.emit();
    void this.router.navigate(['/expenses/add-several']);
  }

  /** For screen readers: what Save is waiting for. */
  protected missing(): string {
    const names = { salary: 'Salary', merchant: 'Shop', categoryId: 'Category', date: 'Date', userId: 'Paid by', paymentMethod: 'Payment' } as const;
    const list = (Object.keys(names) as (keyof typeof names)[]).filter((k) => this.error(k)).map((k) => names[k]);
    return list.length ? `Not saved yet. Please check: ${list.join(', ')}.` : '';
  }

  protected typeNote(text: string): void {
    this.form.controls.note.setValue(text);
    this.form.controls.note.markAsDirty();
  }

  /** Only after a tap on Save, or when the server says so. */
  protected error(field: Exclude<keyof typeof this.form.controls, 'labelIds' | 'cardId'>): string {
    const e = this.form.controls[field].errors;
    if (!e || (!this.tried() && !e['server'])) return '';
    if (e['required'] && (field === 'categoryId' || field === 'paymentMethod')) return 'Choose one';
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
    if (this.saving() || this.amountNumber() === null) return;
    this.open.set(null);
    this.padOpen.set(false);
    if (this.form.invalid) {
      this.tried.set(true);
      this.form.markAllAsTouched();
      this.focusFirstMissing();
      return;
    }
    const v = this.form.getRawValue();
    const back = this.refund()?.amount ?? 0;
    if (this.amountNumber()! < back) return this.serverAmount.set('The refund is more than this');
    const input: ExpenseInput = {
      amount: paise((amountOf(v.amount) ?? NaN) - back), // valid form → always a number
      categoryId: v.categoryId!,
      date: v.date!,
      merchant: v.merchant?.trim() || null,
      note: v.note?.trim() || null,
      paymentMethod: v.paymentMethod || null,
      ...(v.paymentMethod === 'Card' && { cardId: v.cardId }),
      userId: v.userId!,
      // Only what was changed here: somebody may have put a label on it meanwhile.
      ...((this.isEdit ? this.form.controls.labelIds.dirty : v.labelIds?.length) && { labelIds: v.labelIds! }),
    };

    // R31 (design §18.6): an edit that changes the amount or month of a closed month asks first — v13.3 also a
    // category change into / out of the not-counted one (R42), which moves money too.
    // (Adding into a closed month never asks — recording a forgotten expense is normal, R31 AC4.)
    const old = this.stored ?? this.data().expense;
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
        if (outcome.status === 'saved') {
          this.done.set(true); // still `saving`: nothing can be changed or closed any more
          setTimeout(() => this.saved.emit(outcome.expense), tickTime());
          return;
        }
        this.saving.set(false);
        if (outcome.status === 'failed') {
          this.showServerErrors(outcome.fieldErrors, outcome.message);
        }
      });
  }

  /** The first row that needs something gets the focus; nothing opens by itself (R115 AC6, design §74.5). */
  private focusFirstMissing(): void {
    const c = this.form.controls;
    const first = (
      [
        ['salary', '.salary input'],
        ['merchant', '#expense-merchant'],
        ['categoryId', '[data-part="category"] button'],
        ['date', '[data-part="date"] button'],
        ['userId', '[data-part="payer"] button'],
        ['paymentMethod', '[data-part="payment"] button'],
        ['note', '[data-part="note"] button'],
      ] as const
    ).find(([name]) => c[name].invalid);
    // On the phone the shop's field would bring up the keyboard and hide the other red rows: only the row is shown.
    if (first && !(this.phone() && first[0] === 'merchant')) this.focusLater(first[1]);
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
    for (const [name, text] of Object.entries(fieldErrors)) {
      const field = name === 'cardId' ? 'paymentMethod' : name;
      if (field === 'amount') this.serverAmount.set(text);
      if (field === 'note') continue; // no row of its own: a message
      const control = this.form.get(field);
      if (control) {
        control.setErrors({ server: text });
        control.markAsTouched();
        mapped = true;
      }
    }
    if (!mapped) this.notification.error(fieldErrors['note'] ?? message);
  }
}
