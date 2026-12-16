import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, map, tap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Me } from '../../models';
import { applyServerErrors } from '../../utils/server-errors';
import { emailAddress } from '../../utils/validators';
import { RESEND_GAP_SECONDS } from '../code-step/code-step';

export interface EmailDialogData {
  /** The email saved now (Settings → Change email); null / missing = adding one. */
  current?: string | null;
  /**
   * The PIN just typed on the sign-in page (offer after a PIN sign-in, R61 AC8) — skips the PIN field. Kept only in
   * this dialog's memory and dropped when it closes.
   */
  pin?: string;
  /** The one-time "Add an email" offer after sign-in (R61 AC8): "Not now" is remembered on this device. */
  offer?: boolean;
  /** Needed for "Not now". */
  userId?: string;
}

type Step = 'details' | 'code';

const offerKey = (userId: string) => `email.offer.dismissed.${userId}`;

/**
 * Add or change the email for PIN reset (R61 AC7–AC8, design §27.5) — opened from Settings → Security & Account and
 * as the one-time offer after sign-in (so it lives in SharedModule, like PasskeySetupDialog).
 * Step 1: current PIN (unless the offer passes it) + email → a code goes to the NEW address.
 * Step 2: the shared CodeStep → saved. Closes with true when an email was saved.
 * v16.9 (R74 AC13, design §34.6): from Settings on the phone it opens as a bottom sheet (same markup).
 */
@Component({
  selector: 'app-email-dialog',
  standalone: false,
  templateUrl: './email-dialog.html',
  styleUrl: './email-dialog.scss',
})
export class EmailDialog {
  protected readonly data: EmailDialogData =
    inject<EmailDialogData | null>(MAT_DIALOG_DATA, { optional: true }) ??
    inject<EmailDialogData | null>(MAT_BOTTOM_SHEET_DATA, { optional: true }) ??
    {};
  private readonly dialogRef = inject<MatDialogRef<EmailDialog, boolean>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<EmailDialog, boolean>>(MatBottomSheetRef, { optional: true });
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);

  protected readonly step = signal<Step>('details');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly codeError = signal<string | null>(null);
  protected readonly sentTo = signal('');
  protected readonly sentAt = signal(0);
  /** The PIN field shows unless the sign-in offer already knows the PIN. */
  protected readonly askPin = !this.data.pin;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    pin: [this.data.pin ?? '', Validators.required],
    email: ['', [Validators.required, emailAddress]],
  });

  /** Emits true when an email was saved. Give `sheet` (Settings on the phone) to open it as a bottom sheet. */
  static open(dialog: MatDialog, data: EmailDialogData = {}, sheet: MatBottomSheet | null = null): Observable<boolean> {
    const title = data.offer ? 'Add an email' : data.current ? 'Change email' : 'Add email';
    const closed = sheet
      ? sheet.open<EmailDialog, EmailDialogData, boolean>(EmailDialog, { data, ariaLabel: title }).afterDismissed()
      : dialog
          .open<EmailDialog, EmailDialogData, boolean>(EmailDialog, {
            data,
            width: '440px',
            maxWidth: 'calc(100vw - 32px)',
            ariaLabelledBy: 'email-dialog-title',
            autoFocus: 'input',
          })
          .afterClosed();
    return closed.pipe(
      map(Boolean),
      // Offer closed without saving (Not now, Esc, backdrop) → don't ask again on this device (R61 AC8).
      tap((saved) => {
        if (data.offer && !saved && data.userId) EmailDialog.dismissOffer(data.userId);
      }),
    );
  }

  /**
   * Should the one-time "Add an email" offer show after this sign-in (R61 AC8)? Only for a user whose `email` is
   * null — an older server doesn't send the field at all (undefined) and has nowhere to save one.
   */
  static shouldOffer(me: Me): boolean {
    if (me.kind !== 'user' || me.user.email !== null) return false;
    try {
      return localStorage.getItem(offerKey(me.user.id)) !== '1';
    } catch {
      return false; // storage blocked → don't nag on every sign-in
    }
  }

  static dismissOffer(userId: string): void {
    try {
      localStorage.setItem(offerKey(userId), '1');
    } catch {
      /* a convenience only */
    }
  }

  /** Step 1 → code to the new address (also "Resend code"). */
  protected sendCode(): void {
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      return;
    }
    const { pin, email } = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    this.codeError.set(null);
    this.auth.emailStart(pin, email.trim()).subscribe({
      next: (sent) => {
        this.busy.set(false);
        this.sentTo.set(sent.email);
        this.sentAt.set(Date.now());
        this.step.set('code');
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        // A code went to this address less than a minute ago → it's still good: go and enter it.
        const retryAfter = err.status === 429 ? Number(err.error?.retryAfter) : NaN;
        if (retryAfter > 0) {
          this.sentTo.set(email.trim().toLowerCase());
          this.sentAt.set(Date.now() - (RESEND_GAP_SECONDS - retryAfter) * 1000);
          this.step.set('code');
          return;
        }
        if (this.step() === 'code' && err.error?.errors) this.step.set('details');
        // The PIN came from the sign-in page (no PIN field here) → show its error in the box.
        if (!this.askPin && err.error?.errors?.pin) {
          this.error.set(err.error.errors.pin);
          return;
        }
        if (!applyServerErrors(this.form, err)) this.error.set(errorMessage(err));
      },
    });
  }

  protected verify(code: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.codeError.set(null);
    this.auth.emailVerify(code).subscribe({
      next: () => {
        this.notification.success('Email saved. You can now reset your PIN yourself.');
        this.close(true);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        const codeMessage: string | undefined = err.error?.errors?.code;
        if (codeMessage) {
          this.codeError.set(codeMessage);
        } else if (err.error?.errors?.email) {
          this.step.set('details'); // taken in the meantime
          applyServerErrors(this.form, err);
        } else {
          this.error.set(errorMessage(err));
        }
      },
    });
  }

  protected close(saved = false): void {
    this.dialogRef?.close(saved);
    this.sheetRef?.dismiss(saved);
  }
}
