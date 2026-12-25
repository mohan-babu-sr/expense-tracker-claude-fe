import { HttpErrorResponse } from '@angular/common/http';
import { Component, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { CategoryService } from '../../../core/services/category.service';
import { NotificationService } from '../../../core/services/notification.service';
import { UpcomingService } from '../../../core/services/upcoming.service';
import { REMIND_OPTIONS, REPEAT_OPTIONS } from '../../../shared/constants';
import { RemindDays, Repeat, Upcoming, UpcomingInput } from '../../../shared/models';
import { EARLIEST_DATE, fromIsoDate, toIsoDate } from '../../../shared/utils/date.utils';
import { maxAmount, twoDecimals } from '../../../shared/utils/validators';
import { lockWhileSaving } from '../../../shared/utils/lock-while-saving';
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
 * Add / edit an upcoming item (R14 AC1, AC4). Same responsive pattern as the expense form (R1 AC4):
 * a 520px dialog on laptop, full-screen on mobile — open with the static helper.
 * Unlike expenses, the due date may be in the future (that's the point) or the past (shown as overdue).
 */
@Component({
  selector: 'app-upcoming-dialog',
  standalone: false,
  templateUrl: './upcoming-dialog.html',
  styleUrl: './upcoming-dialog.scss',
})
export class UpcomingDialog {
  private readonly data = inject<UpcomingDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<UpcomingDialog, UpcomingDialogResult>>(MatDialogRef);
  private readonly upcomingService = inject(UpcomingService);
  private readonly notification = inject(NotificationService);

  protected readonly isEdit = !!this.data.item;
  protected readonly saving = signal(false);
  private readonly lock = lockWhileSaving(this.saving);
  private readonly once = saveOnce();
  protected readonly repeatOptions = REPEAT_OPTIONS;
  protected readonly remindOptions = REMIND_OPTIONS;
  protected readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] });

  protected readonly minDate = fromIsoDate(EARLIEST_DATE); // R106 AC7
  protected readonly form = inject(FormBuilder).group({
    title: [this.data.item?.title ?? '', [Validators.required, Validators.maxLength(60)]],
    categoryId: [this.data.item?.categoryId ?? '', Validators.required],
    amount: [this.data.item?.amount ?? (null as number | null), [Validators.required, Validators.min(0.01), maxAmount, twoDecimals]],
    dueDate: [this.data.item ? fromIsoDate(this.data.item.dueDate) : (null as Date | null), Validators.required],
    repeat: [this.data.item?.repeat ?? ('none' as Repeat), Validators.required],
    remindDays: [this.data.item?.remindDays ?? (3 as RemindDays), Validators.required], // R87 AC6
    note: [this.data.item?.note ?? '', Validators.maxLength(200)],
  });

  private readonly categoryIdValue = toSignal(this.form.controls.categoryId.valueChanges, {
    initialValue: this.form.controls.categoryId.value,
  });
  protected readonly selectedCategory = computed(() => this.categories().find((c) => c.id === this.categoryIdValue()));

  /** v19.9: Category tapped before the categories have loaded (an empty list does not open) → it opens when they are there. */
  protected categoryWanted = false;
  private readonly categorySelect = viewChild<MatSelect>('categorySelect');

  constructor() {
    afterRenderEffect(() => {
      if (!this.categories().length || !this.categoryWanted) return;
      this.categoryWanted = false;
      this.categorySelect()?.open();
    });
  }

  /** Laptop / tablet: 520px dialog. Phone: full-screen (R14 AC4 → R1 AC4; R45 AC3). Emits the saved item, or 'delete'. */
  static open(dialog: MatDialog, fullScreen: boolean, data: UpcomingDialogData = {}): Observable<UpcomingDialogResult | undefined> {
    const config: MatDialogConfig<UpcomingDialogData> = fullScreen
      ? { data, width: '100vw', maxWidth: '100vw', height: '100dvh', panelClass: 'full-screen-dialog' }
      : { data, width: '520px', maxWidth: 'calc(100vw - 32px)' };
    return dialog
      .open<UpcomingDialog, UpcomingDialogData, UpcomingDialogResult>(UpcomingDialog, { ...config, autoFocus: 'first-tabbable' })
      .afterClosed();
  }

  protected error(field: keyof typeof this.form.controls): string {
    const e = this.form.controls[field].errors;
    if (!e) return '';
    if (e['server']) return e['server'];
    switch (field) {
      case 'title':
        return e['required'] ? 'Title is required' : 'At most 60 characters';
      case 'amount':
        if (e['required']) return 'Amount is required';
        if (e['min']) return 'Amount must be greater than 0';
        if (e['decimals']) return 'Use at most 2 decimals (paise)';
        if (e['tooLarge']) return 'Amount is too large (max ₹100 crore)';
        return 'Enter a valid amount';
      case 'categoryId':
        return 'Choose a category';
      case 'dueDate':
        if (e['matDatepickerParse']) return 'Enter a date as dd/mm/yyyy';
        if (e['matDatepickerMin']) return 'Pick a date from the year 2000 on';
        return 'Due date is required';
      case 'note':
        return 'At most 200 characters';
      default:
        return 'Invalid value';
    }
  }

  /** R87 AC1: Delete moved here from the row's ⋮ menu. */
  protected remove(): void {
    this.dialogRef.close('delete');
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const input: UpcomingInput = {
      title: v.title!.trim(),
      categoryId: v.categoryId!,
      amount: Number(v.amount),
      dueDate: toIsoDate(v.dueDate!),
      repeat: v.repeat!,
      remindDays: v.remindDays!,
      note: v.note?.trim() || null,
    };

    this.saving.set(true);
    const request = this.data.item
      ? this.upcomingService.update(this.data.item.id, input, skipErrorSnackbar())
      : this.upcomingService.create(input, this.once.id, skipErrorSnackbar());

    request.subscribe({
      next: (saved) => {
        this.notification.success(this.isEdit ? 'Item updated' : 'Item added');
        this.dialogRef.close(saved);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        // Server validation (400) → message under its field (NFR3); otherwise snackbar.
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
        this.once.failed(err);
        if (err.error?.code === 'ALREADY_DONE') this.dialogRef.close('reload');
      },
    });
  }
}
