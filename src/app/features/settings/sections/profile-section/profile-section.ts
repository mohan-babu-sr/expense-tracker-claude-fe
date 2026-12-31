import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { filter, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { InstallService } from '../../../../core/services/install.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PasskeyService } from '../../../../core/services/passkey.service';
import { hasAddSeveralDraft } from '../../../../shared/utils/add-several-drafts';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { DeleteAccountSheet } from '../../../../shared/components/delete-account-sheet/delete-account-sheet';
import { EmailDialog } from '../../../../shared/components/email-dialog/email-dialog';
import { PasskeySetupDialog } from '../../../../shared/components/passkey-setup-dialog/passkey-setup-dialog';
import { FormWindow } from '../../../../shared/components/form/form-window';
import { ChangePinDialog } from '../../change-pin-dialog/change-pin-dialog';
import { ExportDataSheet } from '../../export-data-sheet/export-data-sheet';
import { openMyName } from '../../name-sheet/names';
import { PasskeysDialog } from '../../passkeys-dialog/passkeys-dialog';
import { CardPayments } from '../../../../shared/components/card-payment-sheet/card-payment-sheet';
import { ResponsiveDialogService } from '../../../../core/services/responsive-dialog.service';

/**
 * Settings › Your account (R74 AC6, AC15; v24.1 R120 AC8, design §79.4). Name, mobile number; Face ID (where passkeys work), Change PIN,
 * Email for PIN reset; Sign out of all devices and Delete my account (R80 AC1). The admin: Password and admin name.
 */
@Component({
  selector: 'app-profile-section',
  standalone: false,
  templateUrl: './profile-section.html',
  styleUrls: ['../../settings-list.scss', '../section.scss'],
})
export class ProfileSection {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly payments = inject(CardPayments);
  private readonly forms = inject(FormWindow);
  private readonly router = inject(Router);
  private readonly notification = inject(NotificationService);

  protected readonly me = this.auth.me;
  protected readonly userMe = this.auth.userMe;
  protected readonly passkeys = inject(PasskeyService);
  protected readonly adminName = computed(() => {
    const m = this.me();
    return m?.kind === 'admin' ? m.username : '';
  });
  /** Not the admin, not someone waiting to join (they cancel their request instead, R80 AC3). */
  protected readonly isMember = computed(() => this.userMe()?.status === 'active');

  protected editName(): void {
    openMyName(this.forms, this.auth);
  }

  // ---- Face ID (R26 AC3–AC4) — a passkey underneath; shown where the browser can do passkeys ----
  /** DESIGN.md §7: "Face ID" on an iPhone, "Face ID / fingerprint" where the device isn't known. */
  protected readonly faceIdLabel = inject(InstallService).isIos ? 'Face ID' : 'Face ID / fingerprint';
  protected readonly faceIdHint = computed(() => {
    const n = this.userMe()?.passkeyCount ?? 0;
    return n ? `On · ${n} ${n === 1 ? 'device' : 'devices'}` : 'Sign in without typing your PIN';
  });

  /** Set up → the list of devices (add, remove); not yet → set it up on this one. */
  protected openFaceId(): void {
    if (this.userMe()?.passkeyCount) PasskeysDialog.open(this.popups).subscribe();
    else PasskeySetupDialog.open(this.dialog).subscribe();
  }

  protected changePin(): void {
    ChangePinDialog.open(this.forms).subscribe();
  }

  /** R61 AC7: add or change the email for PIN reset. */
  protected openEmail(): void {
    EmailDialog.open(this.popups, { current: this.userMe()?.user.email ?? null }).subscribe();
  }

  /** R82 AC3: "Export my data first" closes the delete sheet with 'export' → the export sheet opens. */
  protected openDelete(): void {
    DeleteAccountSheet.open(this.popups, this.payments).subscribe((r) => {
      if (r === 'export') ExportDataSheet.open(this.popups);
    });
  }

  // ---- Sign out of all devices (R13 AC1a) ----
  protected readonly signingOutAll = signal(false);

  protected signOutAll(): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Sign out of all devices?',
      message:
        'You will be signed out everywhere, including this device, and will need to sign in again on each one.' +
        (hasAddSeveralDraft(this.auth.userMe()?.user.id ?? '') ? ' Your unsaved rows in Add several will be deleted.' : ''),
      confirmText: 'Sign out everywhere',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        tap(() => this.signingOutAll.set(true)),
        switchMap(() => this.auth.logoutAll()),
      )
      .subscribe({
        next: () => {
          this.notification.success('Signed out of all devices');
          void this.router.navigateByUrl('/welcome');
        },
        // Error snackbar comes from the interceptor; stay signed in so the user can retry.
        error: () => this.signingOutAll.set(false),
      });
  }
}
