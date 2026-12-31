import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, Validators } from '@angular/forms';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CardService } from '../../../core/services/card.service';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { REMIND_TILES } from '../../../shared/components/form/form-tiles';
import { FormWindow } from '../../../shared/components/form/form-window';
import { PAYMENT_METHOD_MAP, REMIND_OPTIONS, REPEAT_LABELS, REPEAT_OPTIONS } from '../../../shared/constants';
import { PaymentMethod, RemindDays, Repeat, Upcoming, UpcomingInput } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { cardDigits, cardName } from '../../../shared/utils/card-text';
import { dayLabel, todayIso } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { Paid, withOwn } from '../../../shared/utils/payment-key';
import { saveOnce } from '../../../shared/utils/save-once';

export interface UpcomingDialogData {
  /** Present = edit; absent = add. */
  item?: Upcoming;
}

/**
 * The saved item, 'delete' = the person pressed Delete (the page asks, deletes and offers Undo), or 'reload' = someone else
 * marked it done meanwhile (R89 AC4).
 */
export type UpcomingDialogResult = Upcoming | 'delete' | 'reload';

/**
 * Add / edit an upcoming item (R14 AC1, AC4; v24.0 look: R119, design §78.5).
 * Unlike expenses, the due date may be in the future (that's the point) or the past (shown as overdue).
 */
@Component({
  selector: 'app-upcoming-dialog',
  standalone: false,
  templateUrl: './upcoming-dialog.html',
})
export class UpcomingDialog {
  private readonly item = popupData<UpcomingDialogData>().item;
  protected readonly popup = formPopup<UpcomingDialogResult>();
  private readonly once = saveOnce();
  private readonly upcoming = inject(UpcomingService);
  private readonly notification = inject(NotificationService);
  protected readonly phone = inject(LayoutService).isPhone;

  protected readonly isEdit = !!this.item;
  private readonly me = inject(AuthService).userMe()?.user;
  protected readonly today = todayIso();
  protected readonly remindTiles = REMIND_TILES;
  protected readonly repeatTiles = REPEAT_OPTIONS.map((r) => ({ ...r, id: r.value }));

  protected readonly form = inject(FormBuilder).group({
    title: [this.item?.title ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(60)]],
    categoryId: [this.item?.categoryId ?? '', Validators.required],
    amount: [String(this.item?.amount ?? ''), amountSum],
    dueDate: [this.item?.dueDate ?? '', Validators.required],
    repeat: [this.item?.repeat ?? ('none' as Repeat), Validators.required],
    remindDays: [this.item?.remindDays ?? (3 as RemindDays), Validators.required], // R87 AC6
    note: [this.item?.note ?? '', Validators.maxLength(200)],
    // v26.2 (R126 AC1): added to Expenses by itself; by whom, and how it is paid.
    auto: new FormControl(!!this.item?.auto, { nonNullable: true }),
    userId: [this.item?.auto?.userId ?? this.me?.id ?? ''],
    method: [this.item?.auto?.method ?? (null as PaymentMethod | null), (c: AbstractControl) => (this.asksPayment() && !c.value ? { required: true } : null)],
    cardId: [this.item?.auto?.card?.id ?? (null as string | null)],
  });
  protected readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  /** AC4: the same bill in Plan › Regular: nothing to pay here. */
  protected readonly regular = toSignal(
    this.form.valueChanges.pipe(
      map(() => JSON.stringify([this.form.value.auto, this.form.value.title?.trim(), this.form.value.dueDate])),
      distinctUntilChanged(),
      debounceTime(350),
      switchMap(() => {
        const { auto, title, dueDate } = this.form.value;
        return auto && title?.trim() && dueDate ? this.upcoming.inRegular(title.trim(), dueDate).pipe(catchError(() => of(null))) : of(null);
      }),
      map((found) => found?.name ?? null),
    ),
    { initialValue: this.item?.regular?.name ?? null },
  );

  private readonly members = inject(GroupService).members;
  private readonly people = computed(() => {
    const list = this.members().map(({ id, name }) => ({ id, name }));
    const own = this.item?.auto;
    return own && !list.some((u) => u.id === own.userId) ? [...list, { id: own.userId, name: own.userName }] : list;
  });
  protected readonly payer = computed(() => this.people().find((u) => u.id === this.value().userId));
  protected readonly payerName = computed(() => (this.value().userId === this.me?.id ? 'You' : (this.payer()?.name ?? '')));
  protected readonly payerTiles = computed(() => this.people().map((u) => ({ id: u.id, label: u.id === this.me?.id ? 'You' : u.name, userId: u.id, userName: u.name })));

  private readonly cardService = inject(CardService);
  private readonly cards = this.cardService.choices;
  protected readonly ownCard = this.item?.auto?.card;
  /** The one of my latest expense: chosen when Card is tapped. */
  protected readonly lastCard = signal<string | null>(null);
  protected readonly payment = computed(() => (this.value().method ? PAYMENT_METHOD_MAP[this.value().method!] : null));
  private readonly card = computed(() => (this.value().method === 'Card' && withOwn(this.cards(), this.ownCard).find((c) => c.id === this.value().cardId)) || null);
  protected readonly paymentText = computed(() => (this.card() ? cardName(this.card()!) : (this.payment()?.label ?? '')));
  protected readonly cardTail = computed(() => (this.card() ? cardDigits(this.card()!) : ''));

  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });

  protected readonly category = computed(() => this.categories().find((c) => c.id === this.value().categoryId));
  protected readonly due = computed(() => (this.value().dueDate ? dayLabel(this.value().dueDate!, true) : ''));
  protected readonly repeats = computed(() => REPEAT_LABELS[this.value().repeat ?? 'none']);
  protected readonly remind = computed(() => REMIND_OPTIONS.find((r) => r.value === this.value().remindDays)!.label);
  protected readonly saveLabel = computed(() => {
    const amount = amountOf(this.value().amount);
    return this.isEdit || amount === null ? 'Save' : `Save ${rupees(amount)}`;
  });

  constructor() {
    this.cardService.loadChoices();
    const { auto, method, cardId } = this.form.controls;
    // Switched on: the way I paid last, as in Add expense.
    const expenses = inject(ExpenseService);
    auto.valueChanges
      .pipe(
        filter((on) => on && !method.value),
        switchMap(() => expenses.hints().pipe(catchError(() => of(null)))),
        takeUntilDestroyed(),
      )
      .subscribe((h) => {
        if (!h?.paymentMethod || method.value) return;
        this.lastCard.set(h.cardId ?? null);
        cardId.setValue(h.paymentMethod === 'Card' ? (h.cardId ?? null) : null);
        method.setValue(h.paymentMethod);
      });
  }

  private asksPayment(): boolean {
    return !!this.form?.value.auto && !this.regular();
  }

  protected pay({ paymentMethod, cardId }: Paid): void {
    this.form.patchValue({ method: paymentMethod, cardId });
  }

  static open(forms: FormWindow, data: UpcomingDialogData = {}): Observable<UpcomingDialogResult | undefined> {
    return forms.open<UpcomingDialog, UpcomingDialogData, UpcomingDialogResult>(UpcomingDialog, {
      data,
      label: data.item ? 'Edit upcoming item' : 'Add upcoming item',
      long: true,
      start: data.item ? undefined : 'amount',
    });
  }

  protected error(field: keyof typeof this.form.controls): string {
    const words = {
      title: { required: 'Name is required', pattern: 'Name is required', else: 'At most 60 characters' },
      categoryId: { required: 'Choose one' },
      amount: AMOUNT_WORDS,
      dueDate: { required: 'Choose a day' },
      repeat: {},
      remindDays: {},
      note: { else: 'At most 200 characters' },
      auto: {},
      userId: {},
      method: { required: 'Choose one' },
      cardId: {},
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected setRemind(id: string): void {
    this.form.controls.remindDays.setValue(Number(id) as RemindDays);
  }

  protected setRepeat(id: string): void {
    this.form.controls.repeat.setValue(id as Repeat);
  }

  protected save(): void {
    this.form.controls.method.updateValueAndValidity(); // depends on the switch and on Regular
    if (!this.popup.check(this.form)) return;
    const v = this.form.getRawValue();
    const input: UpcomingInput = {
      title: v.title!.trim(),
      categoryId: v.categoryId!,
      amount: amountOf(v.amount)!,
      dueDate: v.dueDate!,
      repeat: v.repeat!,
      remindDays: v.remindDays!,
      note: v.note?.trim() || null,
      auto: v.auto ? { userId: v.userId!, method: v.method, cardId: v.method === 'Card' ? v.cardId : null } : null,
    };
    const request = this.item
      ? this.upcoming.update(this.item.id, input, skipErrorSnackbar())
      : this.upcoming.create(input, this.once.id, skipErrorSnackbar());
    this.popup.send(
      request,
      this.form,
      (saved) => {
        this.notification.success(this.isEdit ? 'Item updated' : 'Item added');
        this.popup.finish(saved);
      },
      (err) => {
        this.once.failed(err);
        if (err.error?.code === 'ALREADY_DONE') setTimeout(() => this.popup.close('reload'));
      },
    );
  }
}
