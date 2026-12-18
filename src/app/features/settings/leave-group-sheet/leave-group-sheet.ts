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
 * Settings › Members & invites › Leave group (v17.6 R81 AC5, design §41.6), modelled on Delete my account (R80): says
 * what happens BEFORE anything happens — the words come from GET /me/leave-preview, the plan the server leaves by — in
 * three versions: a member, an owner with others (who takes over), the last member (a red box: the group and
 * everything in it go; PIN or Face ID needed). The account stays and stays signed in. Done → "no group yet" page.
 * A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-leave-group-sheet',
  standalone: false,
  templateUrl: './leave-group-sheet.html',
  styleUrls: ['../settings-dialog.scss', './leave-group-sheet.scss'],
})
export class LeaveGroupSheet {
  private readonly auth = inject(AuthService);
  private readonly passkeys = inject(PasskeyService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly dialogRef = inject<MatDialogRef<LeaveGroupSheet>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<LeaveGroupSheet>>(MatBottomSheetRef, { optional: true });

  protected readonly preview = signal<DeletePreview | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly leaving = signal(false);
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

  protected readonly form = inject(FormBuilder).nonNullable.group({
    pin: ['', [Validators.required, Validators.pattern(PIN_PATTERN)]],
  });

  constructor() {
    this.load();
  }

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) {
      sheet.open(LeaveGroupSheet, { ariaLabel: 'Leave group' });
    } else {
      dialog.open(LeaveGroupSheet, {
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        ariaLabelledBy: 'leave-group-title',
        autoFocus: 'dialog', // read first, then decide
      });
    }
  }

  protected load(): void {
    this.loadError.set(null);
    this.auth.leavePreview().subscribe({
      next: (p) => this.preview.set(p),
      error: (err: HttpErrorResponse) => this.loadError.set(errorMessage(err)),
    });
  }

  /** The red button: the last member confirms with the PIN; everyone else just leaves. */
  protected leave(): void {
    if (this.leaving()) return;
    if (!this.preview()?.lastMember) {
      this.send({});
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.send({ pin: this.form.getRawValue().pin });
  }

  /** Last member only: fresh options, the device prompt, then the leave with its answer (R27). */
  protected async leaveWithPasskey(): Promise<void> {
    if (this.leaving()) return;
    this.leaving.set(true);
    this.passkeyError.set(null);
    try {
      const options = await new Promise<AuthenticationOptions>((resolve, reject) =>
        this.passkeys.verifyOptions().subscribe({ next: resolve, error: reject }),
      );
      const passkey = await this.passkeys.answerOnDevice(options);
      this.send({ passkey });
    } catch (err) {
      this.leaving.set(false);
      this.passkeyError.set(
        PasskeyService.isCancel(err) || !(err instanceof HttpErrorResponse) || err.status === 400
          ? "Didn't work — try again or use your PIN"
          : errorMessage(err),
      );
    }
  }

  private send(confirm: DeleteConfirm | Record<string, never>): void {
    const groupName = this.preview()?.groupName ?? '';
    this.leaving.set(true);
    this.auth.leaveGroup(confirm).subscribe({
      next: () => {
        this.close();
        void this.router.navigateByUrl('/no-group').then(() => this.notification.success(`You left ${groupName}`));
      },
      error: (err: HttpErrorResponse) => {
        this.leaving.set(false);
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
