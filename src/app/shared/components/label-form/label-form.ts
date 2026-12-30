import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { map } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { LabelService } from '../../../core/services/label.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Label, LabelInput } from '../../models';
import { dayLabel } from '../../utils/date.utils';
import { amountOf, amountOptional } from '../../utils/expense-validators';
import { newRequestId } from '../../utils/request-id';
import { AMOUNT_WORDS, formPopup, popupData } from '../form/form-popup';

export interface LabelFormData {
  /** Change this one; without it a new one is made. */
  label?: Label;
  /** With the days and the budget. A plain label opened this way becomes a trip and keeps its expenses. */
  trip: boolean;
}

const notBlank = Validators.pattern(/\S/);

/** Make or rename a label, make or change a trip (v22.0, R114 AC1, AC2, AC13). v24.0 look: R119. */
@Component({
  selector: 'app-label-form',
  standalone: false,
  templateUrl: './label-form.html',
})
export class LabelForm {
  private readonly service = inject(LabelService);
  private readonly notification = inject(NotificationService);
  protected readonly popup = formPopup<Label>();
  private readonly data = popupData<LabelFormData>();
  private readonly label = this.data.label;

  protected readonly trip = this.data.trip;
  protected readonly title = this.trip
    ? this.label?.trip ? 'Edit trip or event' : this.label ? `Make “${this.label.name}” a trip` : 'New trip or event'
    : this.label ? 'Rename label' : 'New label';
  private readonly requestId = newRequestId();

  private readonly fb = inject(FormBuilder);
  protected readonly days = this.fb.group(
    {
      from: [this.label?.trip?.from ?? '', Validators.required],
      to: [this.label?.trip?.to ?? '', Validators.required],
      budget: [String(this.label?.trip?.budget ?? ''), amountOptional],
    },
    { validators: (g) => (g.value.from && g.value.to && g.value.to < g.value.from ? { order: true } : null) },
  );
  protected readonly form = this.fb.nonNullable.group({
    name: [this.label?.name ?? '', [Validators.required, notBlank, Validators.maxLength(30)]],
    trip: this.days,
  });
  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly name = computed(() => this.value().name.trim());
  protected readonly from = computed(() => (this.value().trip.from ? dayLabel(this.value().trip.from!, true) : ''));
  protected readonly to = computed(() => (this.value().trip.to ? dayLabel(this.value().trip.to!, true) : ''));

  constructor() {
    if (!this.trip) this.days.disable(); // not part of a plain label's form
  }

  protected error(field: 'name' | 'from' | 'to' | 'budget'): string {
    if (field === 'name') return this.popup.error(this.form.controls.name, { required: 'Enter a name', pattern: 'Enter a name', else: 'At most 30 characters' });
    if (field === 'to' && this.days.hasError('order')) return 'Not before the first day';
    const words = { from: { else: 'Pick the first day' }, to: { else: 'Pick the last day' }, budget: AMOUNT_WORDS };
    return this.popup.error(this.days.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const { from, to, budget } = this.days.getRawValue();
    const input: LabelInput = { name: this.name(), ...(this.trip && { trip: { from: from!, to: to!, budget: amountOf(budget) } }) };
    const quiet = skipErrorSnackbar();
    this.popup.send(
      this.label ? this.service.update(this.label.id, input, quiet) : this.service.create(input, this.requestId, quiet),
      this.form,
      (label) => {
        this.notification.success(this.trip ? 'Trip saved' : 'Label saved');
        this.popup.finish(label);
      },
      (err) => {
        // The API names nested fields "trip.to" or, for one it doesn't know deeper, "trip".
        const trip = err.error?.errors?.trip;
        if (trip) this.days.controls.to.setErrors({ server: trip });
        if (err.status === 404) {
          this.service.refresh().subscribe({ error: () => undefined }); // somebody deleted it meanwhile
          setTimeout(() => this.popup.close());
        }
        return !!trip;
      },
    );
  }
}
