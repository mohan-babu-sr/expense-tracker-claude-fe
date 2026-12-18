import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { GROUP_CODE_PATTERN } from '../../../shared/utils/validators';


/**
 * A code to start from (design §41.6): up to 4 letters of the group name in upper case ("GRP" if it has none),
 * "-" and 6 random digits — "QA Family" → "QAFA-482913". Made here; the server only checks it is free.
 */
export function suggestCode(groupName: string): string {
  const letters = groupName.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'GRP';
  const digits = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
  return `${letters}-${digits}`;
}

/**
 * Settings › Members & invites › New code (v17.6 R81 AC2, design §41.6) — owner only. Says first what changes (the
 * old code stops working at once; requests already sent stay), then a suggested code the owner may edit.
 * A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-group-code-sheet',
  standalone: false,
  templateUrl: './group-code-sheet.html',
  styleUrls: ['../settings-dialog.scss'],
})
export class GroupCodeSheet {
  private readonly groupService = inject(GroupService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject(MatDialogRef<GroupCodeSheet>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<GroupCodeSheet>, { optional: true });

  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    code: [suggestCode(this.groupService.group()?.name ?? ''), [Validators.required, Validators.pattern(GROUP_CODE_PATTERN)]],
  });

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(GroupCodeSheet, { ariaLabel: 'New invite code' });
    else dialog.open(GroupCodeSheet, { width: '440px', maxWidth: 'calc(100vw - 32px)', ariaLabelledBy: 'group-code-title' });
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const code = this.form.getRawValue().code.trim();
    this.saving.set(true);
    this.groupService.changeCode(code).subscribe({
      next: () => {
        this.close();
        this.notification.success(`New invite code: ${code}`);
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
