import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { InstallService } from '../../../core/services/install.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AuthenticationOptions, PasskeyService } from '../../../core/services/passkey.service';
import { DeleteConfirm, DeletePreview } from '../../../shared/models';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { PIN_PATTERN } from '../../../shared/utils/validators';

/**
 * Settings › Privacy & data › Delete my account (v17.5, R80 AC1, design §40.3) — v17.6 (design §41.7) in shared/ so
 * the "no group yet" page opens it too; with no group the preview has no group name and the group lines go. Says what will happen BEFORE anything
 * happens — the words come from GET /me/delete-preview, the same rule the server deletes by — in three versions:
 * a member, an owner with others (who takes over), the last member (a red box: the group and everything in it go).
 * Confirm with the PIN, or Face ID / fingerprint where this device has a passkey. Done → signed out → Welcome.
 * A bottom sheet on the phone, a 440px dialog elsewhere (the house opener, like NotificationsDialog).
 */
@Component({
  selector: 'app-delete-account-sheet',
  standalone: false,
  templateUrl: './delete-account-sheet.html',
  styleUrl: './delete-account-sheet.scss',
})
export class DeleteAccountSheet {
  private readonly auth = inject(AuthService);
  private readonly passkeys = inject(PasskeyService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly dialogRef = inject<MatDialogRef<DeleteAccountSheet>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<DeleteAccountSheet>>(MatBottomSheetRef, { optional: true });

  protected readonly preview = signal<DeletePreview | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly deleting = signal(false);
  protected readonly passkeyError = signal<string | null>(null);

  /** "Use Face ID" on an iPhone, the general words elsewhere (R26). */
  protected readonly passkeyLabel = inject(InstallService).isIos ? 'Use Face ID' : 'Use fingerprint / Face ID';
  protected readonly passkeyAvailable = computed(
    () => this.passkeys.supported() && (this.auth.userMe()?.passkeyCount ?? 0) > 0,
  );
  /** "1 person waiting to join is turned away" / "3 people waiting to join are turned away". */
  protected readonly pendingLine = computed(() => {
    const n = this.preview()?.pendingCount ?? 0;
    return n === 1 ? '1 person waiting to join is turned away.' : `${n} people waiting to join are turned away.`;
  });
  protected readonly buttonText = computed(() =>
    this.preview()?.lastMember ? 'Delete my account and the group' : 'Delete my account',
  );

  protected readonly form = inject(FormBuilder).nonNullable.group({
    pin: ['', [Validators.required, Validators.pattern(PIN_PATTERN)]],
  });

  constructor() {
    this.load();
  }

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) {
      sheet.open(DeleteAccountSheet, { ariaLabel: 'Delete my account' });
    } else {
      dialog.open(DeleteAccountSheet, {
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        ariaLabelledBy: 'delete-account-title',
        autoFocus: 'dialog', // not the PIN field: read first, then decide
      });
    }
  }

  protected load(): void {
    this.loadError.set(null);
    this.auth.deletePreview().subscribe({
      next: (p) => this.preview.set(p),
      error: (err: HttpErrorResponse) => this.loadError.set(errorMessage(err)),
    });
  }

  protected deleteWithPin(): void {
    if (this.form.invalid || this.deleting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.send({ pin: this.form.getRawValue().pin });
  }

  /** Runs straight from the tap: fresh options, the device prompt, then the delete with its answer (R27). */
  protected async deleteWithPasskey(): Promise<void> {
    if (this.deleting()) return;
    this.deleting.set(true);
    this.passkeyError.set(null);
    try {
      const options = await new Promise<AuthenticationOptions>((resolve, reject) =>
        this.passkeys.verifyOptions().subscribe({ next: resolve, error: reject }),
      );
      const passkey = await this.passkeys.answerOnDevice(options);
      this.send({ passkey });
    } catch (err) {
      this.deleting.set(false);
      this.passkeyError.set(
        PasskeyService.isCancel(err) || !(err instanceof HttpErrorResponse) || err.status === 400
          ? "Didn't work — try again or use your PIN"
          : errorMessage(err),
      );
    }
  }

  private send(confirm: DeleteConfirm): void {
    this.deleting.set(true);
    this.auth.deleteAccount(confirm).subscribe({
      next: () => {
        this.close();
        void this.router.navigateByUrl('/welcome').then(() => this.notification.success('Your account is deleted'));
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        if ('passkey' in confirm) this.passkeyError.set("Didn't work — try again or use your PIN");
        else if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
