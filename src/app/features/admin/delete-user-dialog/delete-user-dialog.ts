import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AdminService } from '../../../core/services/admin.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminUser, DeletePreview } from '../../../shared/models';

/**
 * Deletes an account because its owner asked for it by email (v18.4 R91 AC4, design §51.2): what goes and what stays (the
 * server's plan, the same as Delete my account), how to check who is asking, and a tick. Closes with true when deleted.
 */
@Component({
  selector: 'app-delete-user-dialog',
  standalone: false,
  templateUrl: './delete-user-dialog.html',
  styleUrl: './delete-user-dialog.scss',
})
export class DeleteUserDialog {
  protected readonly user = inject<AdminUser>(MAT_DIALOG_DATA);
  private readonly admin = inject(AdminService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject<MatDialogRef<DeleteUserDialog, boolean>>(MatDialogRef);

  protected readonly plan = signal<DeletePreview | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly deleting = signal(false);
  protected readonly tick = new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue });
  protected readonly tickMissing = signal(false);

  constructor() {
    this.load();
  }

  private load(): void {
    this.admin.deletePreview(this.user.id).subscribe({
      next: (plan) => this.plan.set(plan),
      error: (err: HttpErrorResponse) => this.error.set(errorMessage(err)),
    });
  }

  protected remove(): void {
    const plan = this.plan();
    if (!plan || this.deleting()) return;
    this.tickMissing.set(this.tick.invalid);
    if (this.tickMissing()) return;
    this.deleting.set(true);
    this.error.set(null);
    this.admin.deleteUser(this.user.id, plan.lastMember).subscribe({
      next: () => {
        this.notification.success(`${this.user.name}'s account is deleted`);
        this.dialogRef.close(true);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.error.set(errorMessage(err));
        if (err.status === 409) this.load(); // the group changed since the dialog opened: show what is true now
      },
    });
  }
}
