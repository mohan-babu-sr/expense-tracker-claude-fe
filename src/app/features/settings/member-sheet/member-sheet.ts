import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { GroupMember } from '../../../shared/models';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/** What the owner picked in the member sheet (nothing = closed). */
export type MemberAction = 'make-owner' | 'remove';

/**
 * Settings › Members & invites › a member (v17.6 R81 AC3–AC4, design §41.6) — the owner's view of another member:
 * who, their number (the masking rule of the list), when they joined, then Make owner / Remove from group. The sheet
 * only says which was picked; the section asks to confirm (a confirm never stacks on top of a bottom sheet).
 */
@Component({
  selector: 'app-member-sheet',
  standalone: false,
  templateUrl: './member-sheet.html',
  styleUrls: ['../settings-dialog.scss', './member-sheet.scss'],
})
export class MemberSheet {
  private readonly dialogRef = inject<MatDialogRef<MemberSheet, MemberAction>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<MemberSheet, MemberAction>>(MatBottomSheetRef, { optional: true });
  protected readonly member: GroupMember =
    inject<GroupMember | null>(MAT_DIALOG_DATA, { optional: true }) ?? inject<GroupMember>(MAT_BOTTOM_SHEET_DATA);

  static open(popups: ResponsiveDialogService, member: GroupMember): Observable<MemberAction | undefined> {
    return popups.open<MemberSheet, GroupMember, MemberAction>(MemberSheet, {
      data: member,
      label: member.name,
      labelledBy: 'member-sheet-title',
      autoFocus: 'dialog',
    });
  }

  protected pick(action?: MemberAction): void {
    this.dialogRef?.close(action);
    this.sheetRef?.dismiss(action);
  }
}
