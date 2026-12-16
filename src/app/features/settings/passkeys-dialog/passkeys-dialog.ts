import { Component, inject, signal } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, filter, map, switchMap, tap } from 'rxjs';
import { InstallService } from '../../../core/services/install.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PasskeyService } from '../../../core/services/passkey.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { PasskeySetupDialog } from '../../../shared/components/passkey-setup-dialog/passkey-setup-dialog';
import { PasskeyDevice } from '../../../shared/models';

/**
 * Settings → Account → Fingerprint / Face ID (R26 AC3–AC4, design §15.6): my registered devices, Remove, and
 * "Set up on this device" (opens the shared two-step PasskeySetupDialog). The PIN keeps working either way.
 * v16.9 (R74 AC13, design §34.6): a bottom sheet on the phone, a dialog elsewhere — the house opener; set-up and
 * Remove's confirm stay centred dialogs.
 */
@Component({
  selector: 'app-passkeys-dialog',
  standalone: false,
  templateUrl: './passkeys-dialog.html',
  styleUrls: ['../settings-dialog.scss', './passkeys-dialog.scss'],
})
export class PasskeysDialog {
  private readonly passkeys = inject(PasskeyService);
  private readonly dialog = inject(MatDialog);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject(MatDialogRef<PasskeysDialog>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<PasskeysDialog>, { optional: true });

  /** The same words as the Profile switch (R74 AC6). */
  protected readonly title = inject(InstallService).isIos ? 'Face ID devices' : 'Face ID / fingerprint devices';

  protected readonly devices = signal<PasskeyDevice[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly busyId = signal<string | null>(null);

  /** Emits once when it closes (Settings' Face ID switch then shows the real state). */
  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): Observable<void> {
    const closed = phone
      ? sheet.open(PasskeysDialog, { ariaLabel: 'Face ID devices' }).afterDismissed()
      : dialog
          .open(PasskeysDialog, {
            width: '460px',
            maxWidth: 'calc(100vw - 32px)',
            ariaLabelledBy: 'passkeys-title',
            autoFocus: 'dialog',
          })
          .afterClosed();
    return closed.pipe(map(() => undefined));
  }

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loadFailed.set(false);
    this.passkeys.list().subscribe({
      next: (list) => this.devices.set(list),
      error: () => this.loadFailed.set(true),
    });
  }

  protected setUp(): void {
    PasskeySetupDialog.open(this.dialog)
      .pipe(filter(Boolean))
      .subscribe(() => this.load());
  }

  protected remove(device: PasskeyDevice): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Remove this device?',
      message: `"${device.deviceName}" won't be able to sign in or show salaries with fingerprint / Face ID any more. Your PIN still works there.`,
      confirmText: 'Remove',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        tap(() => this.busyId.set(device.id)),
        switchMap(() => this.passkeys.remove(device.id)),
      )
      .subscribe({
        next: () => {
          this.busyId.set(null);
          this.devices.update((list) => (list ?? []).filter((d) => d.id !== device.id));
          this.notification.success('Device removed');
        },
        error: () => this.busyId.set(null),
      });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
