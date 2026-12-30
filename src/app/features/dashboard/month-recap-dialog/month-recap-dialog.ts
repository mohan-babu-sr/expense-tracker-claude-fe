import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { MonthRecap } from '../../../shared/models';
import { addMonths, monthToDate } from '../../../shared/utils/date.utils';

const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const monthShort = new Intl.DateTimeFormat('en-IN', { month: 'short' });

/**
 * v16.3 — the month recap in full (R32 AC1, R68 AC4, design §18.7, §31.10): spent (+ change vs the month before), saved /
 * short (plan months only), top category, who / what ended over budget. Never salaries. v17.9 (R84 AC7): opened from
 * the recap notification, on the phone or in the Notifications list — full screen on the phone bar layout, a 560px dialog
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

  /** "↑ 15% vs Oct" / "↓ 8% vs Oct" / "Same as Oct" — arrow + words, never colour alone (NFR5). */
  protected readonly change = changeText(this.recap);
  /** "Food budget, Group limits, Abhinaya" — empty when nothing ended over. */
  protected readonly overText = [...this.recap.overBudget, ...this.recap.overMembers].join(', ');

  protected readonly good = underBudget(this.recap);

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

/** v23.2 (R117 AC1): there was a budget or a limit, and nothing ended over it. An older server doesn't say → no praise. */
export function underBudget({ hadLimits, overBudget, overMembers }: MonthRecap): boolean {
  return !!hadLimits && !overBudget.length && !overMembers.length;
}

function changeText({ changePct, month }: MonthRecap): { text: string; up: boolean } | null {
  if (changePct === null) return null;
  const prev = monthShort.format(monthToDate(addMonths(month, -1)));
  if (changePct === 0) return { text: `Same as ${prev}`, up: false };
  const whole = Math.abs(Math.round(changePct));
  if (!whole) return { text: `About the same as ${prev}`, up: false };
  return { text: `${changePct > 0 ? '↑' : '↓'} ${whole}% vs ${prev}`, up: changePct > 0 };
}
