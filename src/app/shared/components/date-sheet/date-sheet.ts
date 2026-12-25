import { Component, computed, inject, signal } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { Observable } from 'rxjs';
import { EARLIEST_DATE, fromIsoDate, toIsoDate } from '../../utils/date.utils';

export interface DateSheetData {
  /** The chosen day now (ISO), if any — the calendar opens on it. */
  value: string | null;
  /** Latest day allowed (ISO). */
  max: string;
}

/**
 * v16.7 (R72 AC1, design §32, board 8.03): the phone's "Pick date" — a bottom sheet with the calendar in the app's
 * colours (picked day in the accent, today ringed) and Cancel / Use, like every other popup. Closes with the ISO
 * day, or nothing on Cancel. Laptop / tablet keep the pop-up calendar next to the button (R62).
 */
@Component({
  selector: 'app-date-sheet',
  standalone: false,
  templateUrl: './date-sheet.html',
  styleUrl: './date-sheet.scss',
})
export class DateSheet {
  private readonly ref = inject(MatBottomSheetRef<DateSheet, string>);
  private readonly data = inject<DateSheetData>(MAT_BOTTOM_SHEET_DATA);

  protected readonly minDate = fromIsoDate(EARLIEST_DATE);
  protected readonly maxDate = fromIsoDate(this.data.max);
  protected readonly selected = signal<Date | null>(this.data.value ? fromIsoDate(this.data.value) : null);
  protected readonly startAt = this.selected() ?? this.maxDate;
  /** "Fri, 11 Dec 2026" under the title; "Use 11 Dec" on the button. */
  protected readonly longLabel = computed(() => {
    const d = this.selected();
    return d ? new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(d) : 'No day picked yet';
  });
  protected readonly useLabel = computed(() => {
    const d = this.selected();
    return d ? 'Use ' + new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(d) : 'Use';
  });

  static open(sheet: MatBottomSheet, data: DateSheetData): Observable<string | undefined> {
    return sheet.open<DateSheet, DateSheetData, string>(DateSheet, { data, ariaLabel: 'Pick a date' }).afterDismissed();
  }

  protected cancel(): void {
    this.ref.dismiss();
  }

  protected use(): void {
    const d = this.selected();
    this.ref.dismiss(d ? toIsoDate(d) : undefined);
  }
}
