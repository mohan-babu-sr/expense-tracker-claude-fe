import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, ValidationErrors, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { REMIND_TILES } from '../../../shared/components/form/form-tiles';
import { FormWindow } from '../../../shared/components/form/form-window';
import { REGULAR_EVERY_OPTIONS, REMIND_OPTIONS, everyLabel } from '../../../shared/constants';
import { RegularEvery, RegularItem, RegularItemInput, RemindDays } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { currentMonth, monthLabel, ordinal } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
import { saveOnce } from '../../../shared/utils/save-once';

export interface RegularItemDialogData {
  /** Present = edit; absent = add. */
  item?: RegularItem;
}
/** 'delete' = the person pressed Delete: the tab asks and deletes. */
export type RegularItemResult = RegularItem | 'delete';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "Ends after" must not be before "Starts in" (same rule as the server). Error key `endBeforeStart` on the group. */
function endAfterStart(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startMonth')?.value as string | null;
  const end = group.get('endMonth')?.value as string | null;
  return start && end && end < start ? { endBeforeStart: true } : null;
}

/**
 * Add / edit a regular item template (R18 AC1; v24.0 look: R119, design §78.5).
 * Saving changes the current and future months only — past months keep what they had (R18 AC5).
 */
@Component({
  selector: 'app-regular-item-dialog',
  standalone: false,
  templateUrl: './regular-item-dialog.html',
})
export class RegularItemDialog {
  private readonly item = popupData<RegularItemDialogData>().item;
  protected readonly popup = formPopup<RegularItemResult>();
  private readonly once = saveOnce();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);
  protected readonly phone = inject(LayoutService).isPhone;

  protected readonly isEdit = !!this.item;
  protected readonly remindTiles = REMIND_TILES;
  protected readonly everyTiles = REGULAR_EVERY_OPTIONS.map((o) => ({ id: String(o.value), label: o.label, mark: String(o.value) }));

  protected readonly form = inject(FormBuilder).group(
    {
      name: [this.item?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(40)]],
      amount: [String(this.item?.amount ?? ''), amountSum],
      every: [this.item?.every ?? (1 as RegularEvery), Validators.required],
      startMonth: [this.item?.startMonth ?? currentMonth(), [Validators.required, Validators.pattern(MONTH_PATTERN)]],
      endMonth: [this.item?.endMonth ?? '', Validators.pattern(MONTH_PATTERN)],
      note: [this.item?.note ?? '', Validators.maxLength(200)],
      dueDay: [this.item?.dueDay ?? 0], // R92 AC1; 0 = no fixed day
      remindDays: [this.item?.remindDays ?? (3 as RemindDays)],
      auto: new FormControl(!!this.item?.auto, { nonNullable: true }), // v26.2 (R126 AC12)
    },
    { validators: endAfterStart },
  );
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  protected readonly repeats = computed(() => everyLabel(this.value().every ?? 1));
  protected readonly starts = computed(() => monthLabel(this.value().startMonth || currentMonth(), 'short'));
  protected readonly ends = computed(() => (this.value().endMonth ? `Until ${monthLabel(this.value().endMonth!, 'short')}` : ''));
  protected readonly dueDay = computed(() => this.value().dueDay ?? 0);
  protected readonly day = computed(() => (this.dueDay() ? ordinal(this.dueDay()) : 'No fixed day'));
  protected readonly remind = computed(() => REMIND_OPTIONS.find((r) => r.value === this.value().remindDays)!.label);
  protected readonly saveLabel = computed(() => {
    const amount = amountOf(this.value().amount);
    return this.isEdit || amount === null ? 'Save' : `Save ${rupees(amount)}`;
  });

  static open(forms: FormWindow, data: RegularItemDialogData = {}): Observable<RegularItemResult | undefined> {
    return forms.open<RegularItemDialog, RegularItemDialogData, RegularItemResult>(RegularItemDialog, {
      data,
      label: data.item ? 'Edit regular item' : 'Add regular item',
      long: true,
      start: data.item ? undefined : 'amount',
    });
  }

  protected error(field: 'name' | 'amount' | 'startMonth' | 'note' | 'dueDay' | 'remindDays'): string {
    const words = {
      name: { required: 'Name is required', pattern: 'Name is required', else: 'At most 40 characters' },
      amount: AMOUNT_WORDS,
      startMonth: { else: 'Choose a month' },
      note: { else: 'At most 200 characters' },
      dueDay: {},
      remindDays: {},
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  /** Said at once, not only after Save: both months are chosen, not typed. */
  protected endError(): string {
    return this.form.controls.endMonth.getError('server') ?? (this.form.hasError('endBeforeStart') ? 'The end month is before the start.' : '');
  }

  protected setEvery(id: string): void {
    this.form.controls.every.setValue(Number(id) as RegularEvery);
  }

  protected setRemind(id: string): void {
    this.form.controls.remindDays.setValue(Number(id) as RemindDays);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const v = this.form.getRawValue();
    const input: RegularItemInput = {
      name: v.name!.trim(),
      amount: amountOf(v.amount)!,
      every: v.every!,
      startMonth: v.startMonth!,
      endMonth: v.endMonth || null,
      note: v.note?.trim() || null,
      dueDay: v.dueDay || null,
      remindDays: v.remindDays ?? 3,
      auto: v.auto && !!v.dueDay,
    };
    const request = this.item
      ? this.planService.updateItem(this.item.id, input, skipErrorSnackbar())
      : this.planService.createItem(input, this.once.id, skipErrorSnackbar());
    this.popup.send(
      request,
      this.form,
      (item) => {
        this.notification.success(this.isEdit ? 'Regular item updated' : 'Regular item added');
        this.popup.finish(item);
      },
      (err) => this.once.failed(err),
    );
  }
}
