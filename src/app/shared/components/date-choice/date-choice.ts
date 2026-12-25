import { Component, booleanAttribute, computed, forwardRef, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import type { MatDatepicker } from '@angular/material/datepicker';
import { DateSheet } from '../date-sheet/date-sheet';
import { LayoutService } from '../../../core/services/layout.service';
import { EARLIEST_DATE, addDaysIso, fromIsoDate, toIsoDate, todayIso } from '../../utils/date.utils';

/**
 * The one date control for adding / editing an expense (T205): **Today · Yesterday · 📅 pick** — the two common
 * answers are one tap, any other day goes through the calendar (a sheet on the phone). Value: an ISO date
 * ('2026-12-10'), so it fits reactive forms as `formControlName="date"`; future days can't be picked (`max`).
 *
 *   <app-date-choice formControlName="date" label="Date, row 3" />
 */
@Component({
  selector: 'app-date-choice',
  standalone: false,
  templateUrl: './date-choice.html',
  styleUrl: './date-choice.scss',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateChoice), multi: true }],
  host: { class: 'date-choice', '[class.date-choice--compact]': 'compact()', '[attr.data-value]': 'value() || null' },
})
export class DateChoice implements ControlValueAccessor {
  protected readonly layout = inject(LayoutService);
  private readonly sheet = inject(MatBottomSheet);

  /** Name of the group for screen readers ("Date", "Date, row 3"). */
  readonly label = input('Date');
  /** Latest day allowed (ISO); default today. */
  readonly max = input<string>(todayIso());
  /** Narrow places (the Add several grid): "Yest." and a shorter picked date. */
  readonly compact = input(false, { transform: booleanAttribute });

  protected readonly today = todayIso();
  protected readonly yesterday = addDaysIso(this.today, -1);
  protected readonly value = signal('');
  protected readonly disabled = signal(false);
  protected readonly minDate = fromIsoDate(EARLIEST_DATE);
  protected readonly maxDate = computed(() => fromIsoDate(this.max()));
  protected readonly dateValue = computed(() => (this.value() ? fromIsoDate(this.value()) : null));
  /** A day other than today / yesterday is chosen — the 📅 button shows it. */
  protected readonly isOther = computed(() => !!this.value() && this.value() !== this.today && this.value() !== this.yesterday);
  protected readonly otherLabel = computed(() =>
    this.isOther()
      ? new Intl.DateTimeFormat('en-IN', this.compact() ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric', month: 'short' }).format(
          fromIsoDate(this.value()),
        )
      : this.compact()
        ? 'Pick' // v17.1 (R76 AC4, design §36.2): Today · Yest. · Pick
        : 'Pick date',
  );

  private onChange: (v: string) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  writeValue(v: string | null): void {
    this.value.set(v ?? '');
  }
  registerOnChange(fn: (v: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected choose(iso: string): void {
    if (this.disabled() || iso > this.max() || iso < EARLIEST_DATE) return;
    this.value.set(iso);
    this.onChange(iso);
    this.onTouched();
  }

  /** v16.7 (R72 AC1): the phone gets the date sheet (app colours, Cancel / Use); bigger screens the pop-up. */
  protected openPicker(picker: MatDatepicker<Date>): void {
    if (!this.layout.isPhone()) {
      picker.open();
      return;
    }
    DateSheet.open(this.sheet, { value: this.value() || null, max: this.max() }).subscribe((iso) => {
      this.onTouched();
      if (iso) this.choose(iso);
    });
  }

  protected picked(d: Date | null): void {
    if (d) this.choose(toIsoDate(d));
  }
}
