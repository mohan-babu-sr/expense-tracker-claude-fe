import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { LabelService } from '../../../core/services/label.service';
import { LayoutService } from '../../../core/services/layout.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Label, LabelInput } from '../../models';
import { EARLIEST_DATE, fromIsoDate, toIsoDate } from '../../utils/date.utils';
import { newRequestId } from '../../utils/request-id';
import { maxAmount, twoDecimals } from '../../utils/validators';

export interface LabelFormData {
  /** Change this one; without it a new one is made. */
  label?: Label;
  /** With the days and the budget. A plain label opened this way becomes a trip and keeps its expenses. */
  trip: boolean;
}

const notBlank = Validators.pattern(/\S/);

/** Make or rename a label, make or change a trip (v22.0, R114 AC1, AC2, AC13). Sheet on the phone, dialog elsewhere. */
@Component({
  selector: 'app-label-form',
  standalone: false,
  templateUrl: './label-form.html',
  styleUrl: './label-form.scss',
})
export class LabelForm {
  private readonly service = inject(LabelService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject<MatDialogRef<LabelForm, Label>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<LabelForm, Label>>(MatBottomSheetRef, { optional: true });
  private readonly data = (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA)) as LabelFormData;
  private readonly label = this.data.label;

  protected readonly phone = inject(LayoutService).isPhone;
  protected readonly trip = this.data.trip;
  protected readonly title = this.trip
    ? this.label?.trip ? 'Edit trip or event' : this.label ? `Make “${this.label.name}” a trip` : 'New trip or event'
    : this.label ? 'Rename label' : 'New label';
  protected readonly saving = signal(false);
  protected readonly minDate = fromIsoDate(EARLIEST_DATE);
  private readonly requestId = newRequestId();

  private readonly fb = inject(FormBuilder);
  protected readonly days = this.fb.group({
    from: [this.dayOf('from'), Validators.required],
    to: [this.dayOf('to'), Validators.required],
    budget: [(this.label?.trip?.budget ?? null) as number | null, [Validators.min(0.01), maxAmount, twoDecimals]],
  });
  protected readonly form = this.fb.nonNullable.group({
    name: [this.label?.name ?? '', [Validators.required, notBlank, Validators.maxLength(30)]],
    trip: this.days,
  });
  private readonly nameValue = toSignal(this.form.controls.name.valueChanges, { initialValue: this.form.controls.name.value });
  protected readonly name = computed(() => this.nameValue().trim());
  private readonly from = toSignal(this.days.controls.from.valueChanges, { initialValue: this.days.controls.from.value });
  protected readonly firstDay = computed(() => this.from() ?? this.minDate);

  constructor() {
    if (!this.trip) this.days.disable(); // not part of a plain label's form
  }

  private dayOf(which: 'from' | 'to'): Date | null {
    const day = this.label?.trip?.[which];
    return day ? fromIsoDate(day) : null;
  }

  protected budgetError(): string {
    const c = this.days.controls.budget;
    return c.hasError('min') ? 'Must be more than 0' : c.hasError('twoDecimals') ? 'At most 2 decimals' : 'This amount is too big';
  }

  protected save(): void {
    if (this.saving()) return;
    if (this.form.invalid) return this.form.markAllAsTouched();
    const { from, to, budget } = this.days.getRawValue();
    const input: LabelInput = {
      name: this.name(),
      ...(this.trip && { trip: { from: toIsoDate(from!), to: toIsoDate(to!), budget: budget === null ? null : Number(budget) } }),
    };
    const quiet = skipErrorSnackbar();
    this.busy(true);
    (this.label ? this.service.update(this.label.id, input, quiet) : this.service.create(input, this.requestId, quiet)).subscribe({
      next: (label) => {
        this.busy(false);
        this.notification.success(this.trip ? 'Trip saved' : 'Label saved');
        this.close(label);
      },
      error: (err: HttpErrorResponse) => {
        this.busy(false);
        if (!this.showServerErrors(err)) this.notification.error(errorMessage(err));
        if (err.status === 404) {
          this.service.refresh().subscribe({ error: () => undefined }); // somebody deleted it meanwhile
          this.close();
        }
      },
    });
  }

  /** The API names nested fields "trip.to" or, for one it doesn't know deeper, "trip". */
  private showServerErrors(err: HttpErrorResponse): boolean {
    let shown = false;
    for (const [field, message] of Object.entries((err.error?.errors ?? {}) as Record<string, string>)) {
      const control = this.form.get(field === 'trip' ? 'trip.to' : field);
      control?.setErrors({ server: message });
      control?.markAsTouched();
      shown ||= !!control;
    }
    return shown;
  }

  private busy(on: boolean): void {
    this.saving.set(on);
    if (this.dialogRef) this.dialogRef.disableClose = on;
    if (this.sheetRef) this.sheetRef.disableClose = on;
  }

  protected close(label?: Label): void {
    this.dialogRef?.close(label);
    this.sheetRef?.dismiss(label);
  }
}
