import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';

/**
 * Settings › Members & invites › Group name (v17.6 R81 AC1, design §41.6) — owner only; everyone sees the new name at
 * their next load. A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-group-name-sheet',
  standalone: false,
  templateUrl: './group-name-sheet.html',
  styleUrls: ['../settings-dialog.scss'],
})
export class GroupNameSheet {
  private readonly groupService = inject(GroupService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject(MatDialogRef<GroupNameSheet>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<GroupNameSheet>, { optional: true });

  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.groupService.group()?.name ?? '', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(40)]],
  });

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(GroupNameSheet, { ariaLabel: 'Group name' });
    else dialog.open(GroupNameSheet, { width: '440px', maxWidth: 'calc(100vw - 32px)', ariaLabelledBy: 'group-name-title' });
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.groupService.rename(this.form.getRawValue().name.trim()).subscribe({
      next: () => {
        this.close();
        this.notification.success('Group name saved');
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
      },
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
