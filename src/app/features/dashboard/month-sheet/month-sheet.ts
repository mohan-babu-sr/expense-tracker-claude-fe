import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable, Subscription } from 'rxjs';
import { DashboardService } from '../../../core/services/dashboard.service';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { YearTotals } from '../../../shared/models';
import { currentMonth, monthToDate } from '../../../shared/utils/date.utils';

const short = new Intl.DateTimeFormat('en-IN', { month: 'short' });
const long = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/** "Months in 2026" (R118 AC1, v23.3): the year's months with what they cost; a tap closes with that month, the
 * button with the year ("2026"; v25.0, R121 AC2). */
@Component({
  selector: 'app-month-sheet',
  standalone: false,
  templateUrl: './month-sheet.html',
  styleUrl: './month-sheet.scss',
})
export class MonthSheet {
  private readonly service = inject(DashboardService);
  private readonly dialogRef = inject(MatDialogRef<MonthSheet, string>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<MonthSheet, string>, { optional: true });
  protected readonly chosen: string = inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA);
  private readonly now = currentMonth();

  protected readonly year = signal(Number(this.chosen.slice(0, 4)));
  /** null while they load, and when they can't: the months can be chosen all the same. */
  private readonly totals = signal<YearTotals | null>(null);
  private request?: Subscription;

  protected readonly tiles = computed(() =>
    Array.from({ length: 12 }, (_, i) => {
      const month = `${this.year()}-${String(i + 1).padStart(2, '0')}`;
      const date = monthToDate(month);
      return {
        month,
        name: short.format(date),
        full: long.format(date),
        amount: this.totals()?.months[i].amount ?? null,
        later: month > this.now,
        on: month === this.chosen,
      };
    }),
  );
  protected readonly canGoBack = computed(() => this.totals()?.earlier ?? false);
  protected readonly canGoOn = computed(() => this.year() < Number(this.now.slice(0, 4)));

  constructor() {
    effect(() => {
      const year = String(this.year());
      untracked(() => {
        this.request?.unsubscribe();
        this.totals.set(null);
        this.request = this.service.year(year).subscribe((t) => this.totals.set(t));
      });
    });
  }

  static open(popups: ResponsiveDialogService, month: string): Observable<string | undefined> {
    return popups.open<MonthSheet, string, string>(MonthSheet, {
      label: 'Choose a month',
      labelledBy: 'month-sheet-title',
      data: month,
      width: '440px',
    });
  }

  protected close(month?: string): void {
    this.dialogRef?.close(month);
    this.sheetRef?.dismiss(month);
  }
}
