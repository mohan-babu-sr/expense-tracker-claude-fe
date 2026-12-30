import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { CategoryService } from '../../../core/services/category.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { AMOUNT_WORDS, formPopup, popupData } from '../../../shared/components/form/form-popup';
import { REMIND_TILES } from '../../../shared/components/form/form-tiles';
import { FormWindow } from '../../../shared/components/form/form-window';
import { REMIND_OPTIONS, REPEAT_LABELS, REPEAT_OPTIONS } from '../../../shared/constants';
import { RemindDays, Repeat, Upcoming, UpcomingInput } from '../../../shared/models';
import { rupees } from '../../../shared/utils/amount-text';
import { dayLabel } from '../../../shared/utils/date.utils';
import { amountOf, amountSum } from '../../../shared/utils/expense-validators';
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
  });
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });

  protected readonly category = computed(() => this.categories().find((c) => c.id === this.value().categoryId));
  protected readonly due = computed(() => (this.value().dueDate ? dayLabel(this.value().dueDate!, true) : ''));
  protected readonly repeats = computed(() => REPEAT_LABELS[this.value().repeat ?? 'none']);
  protected readonly remind = computed(() => REMIND_OPTIONS.find((r) => r.value === this.value().remindDays)!.label);
  protected readonly saveLabel = computed(() => {
    const amount = amountOf(this.value().amount);
    return this.isEdit || amount === null ? 'Save' : `Save ${rupees(amount)}`;
  });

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
