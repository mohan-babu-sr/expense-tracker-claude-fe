import { Component, inject, signal } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SafeToSpendMode } from '../../../shared/models';

/**
 * The three choices, in words (R43 AC2); v16.9 (R74 AC9, board "NewSafeSheet"): `sub` says what Home then shows;
 * `short` is the row's value on the hub and in Money & alerts (design §34.3).
 */
export const SAFE_TO_SPEND_OPTIONS: { value: SafeToSpendMode; label: string; sub: string; short: string }[] = [
  { value: 'ignore', label: 'Don’t include them', sub: 'Home shows your balance ÷ days left', short: 'Not included' },
  {
    value: 'show',
    label: 'Show them on a separate line',
    sub: 'Home adds “₹18,000 due before month end” under it',
    short: 'Separate line',
  },
  {
    value: 'subtract',
    label: 'Take them off',
    sub: 'Home sets what’s due aside, then works out your daily amount',
    short: 'Taken off',
  },
];

/**
 * Settings › Money & alerts › Safe to spend (R43 AC2, design §21.6–21.7). Personal: each member picks their own.
 * Save / Cancel (a radio choice shouldn't apply while the user is still comparing options). v16.9 (R74 AC9, AC13,
 * design §34.6): a bottom sheet on the phone, a dialog elsewhere — the house opener.
 */
@Component({
  selector: 'app-safe-to-spend-dialog',
  standalone: false,
  templateUrl: './safe-to-spend-dialog.html',
  styleUrls: ['../settings-dialog.scss', './safe-to-spend-dialog.scss'],
})
export class SafeToSpendDialog {
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject(MatDialogRef<SafeToSpendDialog>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<SafeToSpendDialog>, { optional: true });

  protected readonly options = SAFE_TO_SPEND_OPTIONS;
  protected readonly choice = signal<SafeToSpendMode>(this.auth.safeToSpend());
  protected readonly saving = signal(false);

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(SafeToSpendDialog, { ariaLabel: 'Safe to spend' });
    else
      dialog.open(SafeToSpendDialog, {
        width: '460px',
        maxWidth: 'calc(100vw - 32px)',
        ariaLabelledBy: 'sts-title',
        autoFocus: 'first-tabbable',
      });
  }

  protected save(): void {
    if (this.choice() === this.auth.safeToSpend()) {
      this.close();
      return;
    }
    this.saving.set(true);
    this.auth.updatePrefs({ safeToSpend: this.choice() }).subscribe({
      next: () => {
        this.notification.success('Safe to spend updated');
        this.close();
      },
      error: () => this.saving.set(false), // the interceptor shows the error snackbar
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
