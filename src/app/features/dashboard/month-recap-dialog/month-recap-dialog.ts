import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { MonthRecap } from '../../../shared/models';
import { monthToDate } from '../../../shared/utils/date.utils';

const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' });

/**
 * v16.3 — the month recap in full (R68 AC4, design §31.10): full screen on the phone bar layout, a 560px dialog
 * elsewhere. "See <Month> on Home" closes with 'see' (the page moves Home to that month); Close / Esc just close.
 */
@Component({
  selector: 'app-month-recap-dialog',
  standalone: false,
  templateUrl: './month-recap-dialog.html',
  styleUrl: './month-recap-dialog.scss',
})
export class MonthRecapDialog {
  protected readonly recap = inject<MonthRecap>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<MonthRecapDialog, 'see'>);
  protected readonly month = monthName.format(monthToDate(this.recap.month));

  static open(dialog: MatDialog, recap: MonthRecap, phone: boolean): Observable<'see' | undefined> {
    const name = monthName.format(monthToDate(recap.month));
    return dialog
      .open<MonthRecapDialog, MonthRecap, 'see'>(MonthRecapDialog, {
        data: recap,
        ariaLabel: `${name} recap`,
        autoFocus: 'dialog',
        ...(phone
          ? { width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh', panelClass: 'full-screen-dialog' }
          : { width: '560px', maxWidth: 'calc(100vw - 32px)' }),
      })
      .afterClosed();
  }

  protected see(): void {
    this.ref.close('see');
  }
}
