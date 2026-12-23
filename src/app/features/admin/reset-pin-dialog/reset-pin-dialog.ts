import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AdminService } from '../../../core/services/admin.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminUser } from '../../../shared/models';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { PIN_PATTERN, notEasyPin } from '../../../shared/utils/validators';

/**
 * "Forgot PIN" (R13 AC4, AC6): the admin sets a new PIN and tells the person (no SMS).
 * The server also unlocks the account and signs it out everywhere. Closes with true when done.
 * v18.2 (R89 AC13): only when the group's owner confirms that this person asked; for the owner, another member confirms.
 */
@Component({
  selector: 'app-reset-pin-dialog',
  standalone: false,
  templateUrl: './reset-pin-dialog.html',
  styleUrl: './reset-pin-dialog.scss',
})
export class ResetPinDialog {
  protected readonly user = inject<AdminUser>(MAT_DIALOG_DATA);
  private readonly admin = inject(AdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject<MatDialogRef<ResetPinDialog, boolean>>(MatDialogRef);

  protected readonly saving = signal(false);

  private readonly members = toSignal(
    this.user.groupId ? this.admin.listUsers({ groupId: this.user.groupId, status: 'active' }) : of<AdminUser[]>([]),
  );
  /** Who can confirm it; undefined while loading, empty = nobody else (no group, or alone in it). */
  protected readonly confirmers = computed(() => {
    const others = this.members()?.filter((m) => m.id !== this.user.id);
    return this.user.role === 'owner' ? others : others?.filter((m) => m.role === 'owner');
  });
  protected readonly tickLabel = computed(() => {
    if (!this.confirmers()?.length) return 'I checked who is asking';
    return this.user.role === 'owner' ? 'Another member confirmed this' : 'The owner confirmed this';
  });
  protected readonly form = inject(FormBuilder).nonNullable.group({
    pin: ['', [Validators.required, Validators.pattern(PIN_PATTERN), notEasyPin]],
    confirmed: [false, Validators.requiredTrue],
  });

  protected tickMissing(): boolean {
    const c = this.form.controls.confirmed;
    return c.touched && c.invalid;
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.admin.resetPin(this.user.id, this.form.getRawValue().pin, skipErrorSnackbar()).subscribe({
      next: () => {
        this.notification.success(`New PIN set for ${this.user.name}. Tell them the PIN.`);
        this.dialogRef.close(true);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }
}
