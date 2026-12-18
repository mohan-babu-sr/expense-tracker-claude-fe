import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { GROUP_CODE_PATTERN } from '../../../shared/utils/validators';

/**
 * Waiting for approval › Change group code (v17.5, R80 AC4, design §40.4): send the join request to another group.
 * "No group with this code" / "You already asked to join this group" land on the field; success closes and the page
 * shows the new group (AuthService state). A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-change-code-sheet',
  standalone: false,
  templateUrl: './change-code-sheet.html',
  styleUrl: './change-code-sheet.scss',
})
export class ChangeCodeSheet {
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject<MatDialogRef<ChangeCodeSheet>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<ChangeCodeSheet>>(MatBottomSheetRef, { optional: true });

  protected readonly sending = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(GROUP_CODE_PATTERN)]],
  });

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) {
      sheet.open(ChangeCodeSheet, { ariaLabel: 'Change group code' });
    } else {
      dialog.open(ChangeCodeSheet, {
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        ariaLabelledBy: 'change-code-title',
      });
    }
  }

  protected send(): void {
    if (this.form.invalid || this.sending()) {
      this.form.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.auth.changeJoinRequest(this.form.getRawValue().code.trim()).subscribe({
      next: () => {
        this.close();
        this.notification.success('Request sent'); // the page itself now names the new group
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
