import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { monthLabel } from '../../../shared/utils/date.utils';

export interface CalendarSheetData {
  month: string;
  byDay: { date: string; amount: number }[];
}

/** "By day" of the Trend card (R118 AC6, v23.3): the month's calendar; closes with the day that was tapped. */
@Component({
  selector: 'app-calendar-sheet',
  standalone: false,
  templateUrl: './calendar-sheet.html',
  styleUrl: './calendar-sheet.scss',
})
export class CalendarSheet {
  private readonly dialogRef = inject(MatDialogRef<CalendarSheet, string>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<CalendarSheet, string>, { optional: true });
  protected readonly data: CalendarSheetData = inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA);
  protected readonly title = `${monthLabel(this.data.month)} by day`;

  static open(popups: ResponsiveDialogService, data: CalendarSheetData): Observable<string | undefined> {
    return popups.open<CalendarSheet, CalendarSheetData, string>(CalendarSheet, {
      label: 'Spending by day',
      labelledBy: 'calendar-sheet-title',
      data,
      width: '480px',
    });
  }

  protected close(day?: string): void {
    this.dialogRef?.close(day);
    this.sheetRef?.dismiss(day);
  }
}
