import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PASSKEY_FAILED } from '../../../shared/components/confirm-identity/confirm-identity';
import { DeleteConfirm } from '../../../shared/models';
import { saveBlobResponse } from '../../../shared/utils/download.utils';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { PIN_PATTERN } from '../../../shared/utils/validators';

/**
 * Settings › Privacy & data › Export my data (v17.7 R82 AC1–AC3, design §42.5): what is in the file, the salary
 * warning, then Face ID or the PIN (shared `app-confirm-identity`) → POST /me/export → the .xlsx is saved
 * (`saveBlobResponse`) → "Downloaded <file>". Any active member, the whole group. A wrong PIN counts toward the
 * sign-in lock (shown on the field); 5 files an hour (the server's message as a snackbar).
 * A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-export-data-sheet',
  standalone: false,
  templateUrl: './export-data-sheet.html',
  styleUrls: ['../settings-dialog.scss', './export-data-sheet.scss'],
})
export class ExportDataSheet {
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject<MatDialogRef<ExportDataSheet>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<ExportDataSheet>>(MatBottomSheetRef, { optional: true });

  protected readonly busy = signal(false);
  protected readonly passkeyError = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    pin: ['', [Validators.required, Validators.pattern(PIN_PATTERN)]],
  });

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) {
      sheet.open(ExportDataSheet, { ariaLabel: 'Export my data' });
    } else {
      dialog.open(ExportDataSheet, {
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        ariaLabelledBy: 'export-data-title',
        autoFocus: 'dialog', // read what is in the file first
      });
    }
  }

  protected downloadWithPin(): void {
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      return;
    }
    this.send({ pin: this.form.getRawValue().pin });
  }

  /** The device's Face ID / fingerprint answer (from `app-confirm-identity`) → the download (R27). */
  protected downloadWithPasskey(passkey: unknown): void {
    if (!this.busy()) this.send({ passkey });
  }

  private send(confirm: DeleteConfirm): void {
    this.busy.set(true);
    this.auth.exportData(confirm).subscribe({
      next: (response) => {
        const name = saveBlobResponse(response, 'expense-tracker.xlsx');
        this.close();
        this.notification.success(`Downloaded ${name}`);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        if ('passkey' in confirm && err.status === 400) this.passkeyError.set(PASSKEY_FAILED);
        else if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
