import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSlideToggleChange } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { filter, switchMap, tap } from 'rxjs';
import { errorMessage } from '../../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../../core/services/auth.service';
import { InstallService } from '../../../../core/services/install.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { PasskeyService } from '../../../../core/services/passkey.service';
import { hasAddSeveralDraft } from '../../../../shared/utils/add-several-drafts';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { EmailDialog } from '../../../../shared/components/email-dialog/email-dialog';
import { PasskeySetupDialog } from '../../../../shared/components/passkey-setup-dialog/passkey-setup-dialog';
import { applyServerErrors } from '../../../../shared/utils/server-errors';
import { FormWindow } from '../../../../shared/components/form/form-window';
import { ChangePinDialog } from '../../change-pin-dialog/change-pin-dialog';
import { PasskeysDialog } from '../../passkeys-dialog/passkeys-dialog';
import { ResponsiveDialogService } from '../../../../core/services/responsive-dialog.service';

/**
 * Settings › Profile & sign-in (R74 AC6, AC15; design §34.7; board "NewProfileSignIn").
 * - Name as a field (1–40 characters, the same rule and call as the old dialog): Save shows while it differs from
 *   the saved name; Enter saves.
 * - Mobile + group: read-only rows with a Locked pill, one note under them.
 * - Sign-in: Face ID switch (where passkeys work), Change PIN, Email for PIN reset (Verified), then Sign out of all
 *   devices (danger, the existing confirm). The admin: Password and admin name + Sign out of all devices.
 */
@Component({
  selector: 'app-profile-section',
  standalone: false,
  templateUrl: './profile-section.html',
  styleUrls: ['../../settings-list.scss', './profile-section.scss'],
})
export class ProfileSection {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly popups = inject(ResponsiveDialogService);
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
  protected readonly roleLine = computed(() => {
    const m = this.userMe();
    return m?.group ? `${m.group.name} · ${m.user.role === 'owner' ? 'Owner' : 'Member'}` : '';
  });

  // ---- Name (R74 AC6, design §34.7) ----
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.userMe()?.user.name ?? '', [Validators.required, Validators.maxLength(40)]],
  });
  protected readonly saving = signal(false);
  private readonly typed = toSignal(this.form.controls.name.valueChanges, { initialValue: this.form.controls.name.value });
  /** Save shows only while the field differs from the saved name. */
  protected readonly changed = computed(() => this.typed().trim() !== (this.userMe()?.user.name ?? ''));

  protected saveName(): void {
    const control = this.form.controls.name;
    control.setValue(control.value.trim());
    control.markAsTouched();
    if (this.form.invalid || this.saving() || !this.changed()) return;
    this.saving.set(true);
    this.auth.updateName(control.value, skipErrorSnackbar()).subscribe({
      next: () => {
        this.saving.set(false);
        this.notification.success('Name saved');
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }

  // ---- Face ID (R26 AC3–AC4) — a passkey underneath; shown where the browser can do passkeys ----
  /** DESIGN.md §7: "Face ID" on an iPhone, "Face ID / fingerprint" where the device isn't known. */
  protected readonly faceIdLabel = inject(InstallService).isIos ? 'Face ID' : 'Face ID / fingerprint';
  protected readonly faceIdOn = computed(() => (this.userMe()?.passkeyCount ?? 0) > 0);

  /**
   * On → set up on this device (the shared two-step dialog). Off → the device list, where one is removed (a passkey
   * belongs to a device, so "off" needs a choice). Either way the switch then shows the real state.
   */
  protected toggleFaceId(event: MatSlideToggleChange): void {
    const done = () => (event.source.checked = this.faceIdOn());
    if (event.checked) PasskeySetupDialog.open(this.dialog).subscribe(done);
    else PasskeysDialog.open(this.popups).subscribe(done);
  }

  protected openPasskeys(): void {
    PasskeysDialog.open(this.popups).subscribe();
  }

  protected changePin(): void {
    ChangePinDialog.open(this.forms).subscribe();
  }

  /** R61 AC7: add or change the email for PIN reset. */
  protected openEmail(): void {
    EmailDialog.open(this.popups, { current: this.userMe()?.user.email ?? null }).subscribe();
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
