import { Component, ElementRef, TemplateRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Observable, catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { CardService } from '../../../core/services/card.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { REMIND_TILES } from '../../../shared/components/form/form-tiles';
import { FormWindow } from '../../../shared/components/form/form-window';
import { REMIND_OPTIONS } from '../../../shared/constants';
import { CardDates, CardDetails, CardFields, CardInput, RemindDays, SameBill } from '../../../shared/models';
import { READY_COLOURS, hexOf, inkOn } from '../../../shared/utils/card-colours';
import { cardDays, cardDaysShort, payByText, shortDate } from '../../../shared/utils/card-text';
import { ordinal } from '../../../shared/utils/date.utils';
import { amountOf, amountOptional, isZero } from '../../../shared/utils/expense-validators';
import { saveOnce } from '../../../shared/utils/save-once';

/** The saved card, or 'remove' = the person pressed Remove (the page asks). */
export type CardFormResult = CardDetails | 'remove';

/** Add / edit a card (v26.0, R122 AC1, AC13, AC22, design §81.6). Only the last 4 digits: there is no field for more. */
@Component({
  selector: 'app-card-form',
  standalone: false,
  templateUrl: './card-form.html',
  styleUrl: './card-form.scss',
})
export class CardForm {
  private readonly cards = inject(CardService);
  private readonly upcoming = inject(UpcomingService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly once = saveOnce();
  protected readonly popup = formPopup<CardFormResult>();
  private readonly sheets = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);
  protected readonly phone = this.layout.isPhone;
  protected readonly card = popupData<{ card?: CardFields }>().card;
  protected readonly colours = READY_COLOURS;
  protected readonly hexOf = hexOf;
  protected readonly inkOn = inkOn;
  protected readonly remindTiles = REMIND_TILES;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.card?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(30)]],
    last4: [this.card?.last4 ?? '', [Validators.required, Validators.pattern(/^\d{4}$/)]],
    shade: [this.card ? (this.card.shade ?? this.card.colour) : 'blue'],
    billDay: [this.card?.billDay ?? 0, Validators.min(1)],
    payDay: [this.card?.payDay ?? 0, Validators.min(1)],
    remindDays: [this.card?.remindDays ?? (3 as RemindDays)],
    toPay: ['', (c: AbstractControl<string>) => (isZero(c.value) ? null : amountOptional(c))],
    shared: [this.card?.shared ?? true],
  });
  protected readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });

  protected readonly line = computed(() => {
    const { billDay, payDay } = this.value();
    return billDay && payDay ? (this.layout.navMode() === 'side' ? cardDays : cardDaysShort)(billDay, payDay) : '';
  });
  protected readonly billDay = computed(() => (this.value().billDay ? `${ordinal(this.value().billDay)} of the month` : ''));
  protected readonly payDay = computed(() => {
    const { billDay, payDay } = this.value();
    return !payDay ? '' : billDay ? payByText(billDay, payDay) : ordinal(payDay);
  });
  protected readonly remind = computed(() => REMIND_OPTIONS.find((r) => r.value === this.value().remindDays)!.label);

  // ---- Colour (v26.2, R128, design §83.7) ----------------------------------------------------------------------
  /** `#rrggbb` when it isn't one of the ready ones. */
  protected readonly own = computed(() => (this.value().shade.startsWith('#') ? this.value().shade : ''));
  /** The picker in place (tablet, laptop); on the phone it is a sheet of its own. */
  protected readonly picking = signal(false);

  protected choose(id: string): void {
    this.set('shade', id);
    this.picking.set(false);
  }

  protected openOwn(sheet: TemplateRef<unknown>): void {
    if (this.phone()) this.sheets.open(sheet, { ariaLabel: 'Your own colour', autoFocus: 'dialog' });
    else this.picking.update((open) => !open);
  }

  protected closeOwn(): void {
    this.sheets.dismiss();
  }

  // ---- Another bill day or pay-by day (AC13) ------------------------------------------------------------------
  /** What the next bill becomes; the server works it out with the same function it saves by. */
  private readonly days = toSignal(
    toObservable(computed(() => `${this.value().billDay}-${this.value().payDay}`)).pipe(
      switchMap(() => {
        const { billDay, payDay } = this.value();
        if (!this.card || (billDay === this.card.billDay && payDay === this.card.payDay)) return of(null);
        return this.cards.dates(this.card.id, billDay, payDay).pipe(catchError(() => of(null)));
      }),
    ),
    { initialValue: null as CardDates | null },
  );
  protected readonly change = computed(() => {
    const d = this.days();
    if (!d) return null;
    const title = d.closesOn > d.before ? 'The next bill is longer, once' : d.closesOn < d.before ? 'The next bill is shorter, once' : 'From the next bill on';
    return {
      title,
      rows: [
        { label: 'Next bill', value: `${shortDate(d.from)} to ${shortDate(d.closesOn)}` },
        { label: 'Length', value: `${d.days} days` },
        { label: 'Pay it by', value: shortDate(d.dueOn) },
        ...(d.closesOn === d.before ? [] : [{ label: 'After that', value: `On the ${ordinal(this.value().billDay)}` }]),
        { label: `Bill of ${shortDate(d.lastClosed)}`, value: 'Stays as it is' },
      ],
    };
  });

  /** Below the last row, maybe out of sight: brought into view when it appears. */
  private readonly changeBox = viewChild<ElementRef<HTMLElement>>('changeBox');

  // ---- The same bill somewhere else (AC22) --------------------------------------------------------------------
  protected readonly same = signal<SameBill>({ upcoming: [], regular: [] });

  constructor() {
    if (this.card) {
      afterRenderEffect(() => this.changeBox()?.nativeElement.scrollIntoView({ block: 'nearest' }));
      return;
    }
    this.form.valueChanges
      .pipe(
        debounceTime(500),
        map(() => {
          const { name, last4 } = this.form.getRawValue();
          return { name: name.trim(), last4: /^\d{4}$/.test(last4) ? last4 : '' };
        }),
        distinctUntilChanged((a, b) => a.name === b.name && a.last4 === b.last4),
        filter(({ name, last4 }) => !!name || !!last4),
        switchMap(({ name, last4 }) => this.cards.sameBill(name, last4).pipe(catchError(() => of({ upcoming: [], regular: [] })))),
        takeUntilDestroyed(),
      )
      .subscribe((same) => this.same.set(same));
  }

  static open(forms: FormWindow, card?: CardFields): Observable<CardFormResult | undefined> {
    return forms.open<CardForm, { card?: CardFields }, CardFormResult>(CardForm, {
      data: { card },
      label: card ? 'Edit card' : 'Add card',
      long: true,
      start: card ? undefined : 'text',
    });
  }

  protected dropUpcoming(item: { id: string; title: string }): void {
    this.upcoming
      .delete(item.id)
      .pipe(switchMap(() => {
        this.same.update((s) => ({ ...s, upcoming: s.upcoming.filter((u) => u.id !== item.id) }));
        return this.notification.undo(`“${item.title}” removed from Upcoming`);
      }), switchMap(() => this.upcoming.restore(item.id)))
      .subscribe(() => {
        this.same.update((s) => ({ ...s, upcoming: [item, ...s.upcoming] }));
        this.notification.success('Item restored');
      });
  }

  /** There it changes the plan, so it is only shown, not removed from here. */
  protected openRegular(): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Go to Plan now?',
      message: 'This card is not saved yet.',
      confirmText: 'Open Plan',
      cancelText: 'Stay here',
      destructive: false,
    })
      .pipe(filter(Boolean))
      .subscribe(() => {
        this.popup.close();
        void this.router.navigate(['/plan'], { queryParams: { tab: 'regular' } });
      });
  }

  // ---- Fields -------------------------------------------------------------------------------------------------
  protected set<K extends 'billDay' | 'payDay' | 'remindDays' | 'shade'>(field: K, value: number | string): void {
    this.form.controls[field].setValue(value as never);
    this.form.controls[field].markAsDirty();
  }

  protected error(field: 'name' | 'last4' | 'billDay' | 'payDay' | 'toPay'): string {
    const words = {
      name: { required: 'Enter a name', pattern: 'Enter a name', else: 'At most 30 characters' },
      last4: { required: 'Enter 4 digits', else: 'Enter 4 digits' },
      billDay: { else: 'Choose a day' },
      payDay: { else: 'Choose a day' },
      toPay: AMOUNT_WORDS,
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const { toPay, ...rest } = this.form.getRawValue();
    const input: CardInput = { ...rest, name: rest.name.trim() };
    const request = this.card
      ? this.cards.update(this.card.id, input, skipErrorSnackbar())
      : this.cards.create({ ...input, toPay: amountOf(toPay) ?? 0 }, this.once.id, skipErrorSnackbar());
    this.popup.send(
      request,
      this.form,
      (card) => {
        this.notification.success(this.card ? 'Card saved' : 'Card added');
        this.popup.finish(card);
      },
      (err) => this.once.failed(err),
    );
  }
}
