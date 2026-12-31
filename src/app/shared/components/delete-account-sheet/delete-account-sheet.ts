import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Observable, switchMap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { DeleteConfirm, DeletePreview } from '../../../shared/models';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { PIN_PATTERN } from '../../../shared/utils/validators';
import { CardPayments } from '../card-payment-sheet/card-payment-sheet';
import { PayCard, payThenBack } from '../unpaid-cards/unpaid-cards';
import { PASSKEY_FAILED } from '../confirm-identity/confirm-identity';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/**
 * Settings › Your account › Delete my account (v17.5, R80 AC1, design §40.3) — v17.6 (design §41.7) in shared/ so
 * the "no group yet" page opens it too; with no group the preview has no group name and the group lines go. Says what will happen BEFORE anything
 * happens — the words come from GET /me/delete-preview, the same rule the server deletes by — in three versions:
 * a member, an owner with others (who takes over), the last member (a red box: the group and everything in it go).
 * Confirm with the PIN, or Face ID / fingerprint where this device has a passkey. Done → signed out → Welcome.
 * A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 * v17.7 (R82 AC3, design §42.5): the Face ID / PIN block is the shared `app-confirm-identity`; a member of a group gets
 * **Export my data first** — the sheet closes with `'export'` and the opener (Settings) opens the export sheet.
 */
@Component({
  selector: 'app-delete-account-sheet',
  standalone: false,
  templateUrl: './delete-account-sheet.html',
  styleUrl: './delete-account-sheet.scss',
})
export class DeleteAccountSheet {
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly dialogRef = inject<MatDialogRef<DeleteAccountSheet, DeleteSheetResult | PayCard>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<DeleteAccountSheet, DeleteSheetResult | PayCard>>(MatBottomSheetRef, {
    optional: true,
  });

  protected readonly preview = signal<DeletePreview | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly deleting = signal(false);
  protected readonly passkeyError = signal<string | null>(null);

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

  /** Emits `'export'` when the person chose Export my data first (the opener opens that sheet), else undefined. */
  static open(popups: ResponsiveDialogService, payments: CardPayments): Observable<DeleteSheetResult | undefined> {
    const closed = popups.open<DeleteAccountSheet, undefined, DeleteSheetResult | PayCard>(DeleteAccountSheet, {
      label: 'Delete my account',
      labelledBy: 'delete-account-title',
      autoFocus: 'dialog', // not the PIN field: read first, then decide
    });
    return closed.pipe(switchMap((r) => payThenBack<DeleteSheetResult>(r, payments, () => DeleteAccountSheet.open(popups, payments))));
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

  /** The device's Face ID / fingerprint answer (from `app-confirm-identity`) → the delete (R27). */
  protected deleteWithPasskey(passkey: unknown): void {
    if (!this.deleting()) this.send({ passkey });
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
        if (err.error?.code === 'CARDS_NOT_PAID') return this.load(); // something was bought meanwhile
        if ('passkey' in confirm) this.passkeyError.set(PASSKEY_FAILED);
        else if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }

  /** R82 AC3: close and let the opener show Export my data. */
  protected exportFirst(): void {
    this.close('export');
  }

  protected close(result?: DeleteSheetResult | PayCard): void {
    this.dialogRef?.close(result);
    this.sheetRef?.dismiss(result);
  }
}

/** How the delete sheet can end besides Cancel / deleted: the person chose Export my data first. */
export type DeleteSheetResult = 'export';
