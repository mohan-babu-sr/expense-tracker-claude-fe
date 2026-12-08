import { Component, inject, signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SafeToSpendMode } from '../../../shared/models';

/** The three choices, in words (R43 AC2) — also used for the Settings row subtitle. */
export const SAFE_TO_SPEND_OPTIONS: { value: SafeToSpendMode; label: string; sub: string }[] = [
  { value: 'ignore', label: 'Don’t include upcoming payments', sub: 'Your balance ÷ days left — as before' },
  { value: 'show', label: 'Show them on a separate line', sub: 'e.g. “₹18,000 due before month end” under it' },
  { value: 'subtract', label: 'Subtract them', sub: 'Keeps what’s due aside before working out your daily amount' },
];

/**
 * Settings → Spending → Safe to spend (R43 AC2, design §21.6–21.7). Personal: each member picks their own.
 * Save / Cancel (a radio choice shouldn't apply while the user is still comparing options).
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
  private readonly dialogRef = inject(MatDialogRef<SafeToSpendDialog>);

  protected readonly options = SAFE_TO_SPEND_OPTIONS;
  protected readonly choice = signal<SafeToSpendMode>(this.auth.safeToSpend());
  protected readonly saving = signal(false);

  static open(dialog: MatDialog): void {
    dialog.open(SafeToSpendDialog, { width: '460px', maxWidth: 'calc(100vw - 32px)', autoFocus: 'first-tabbable' });
  }

  protected save(): void {
    if (this.choice() === this.auth.safeToSpend()) {
      this.dialogRef.close();
      return;
    }
    this.saving.set(true);
    this.auth.updatePrefs({ safeToSpend: this.choice() }).subscribe({
      next: () => {
        this.notification.success('Safe to spend updated');
        this.dialogRef.close();
      },
      error: () => this.saving.set(false), // the interceptor shows the error snackbar
    });
  }
}
