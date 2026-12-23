import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';

interface ClearData {
  /** "All 8 go" / "It goes" / "All of them go". */
  what: string;
}

/**
 * Clear all asks first (v17.9, R84 AC4, design §44.4): a bottom sheet on the phone, a dialog elsewhere (the house
 * opener). Emits true only for the red button.
 */
@Component({
  selector: 'app-clear-notifications-sheet',
  standalone: false,
  templateUrl: './clear-notifications-sheet.html',
  styleUrl: './clear-notifications-sheet.scss',
})
export class ClearNotificationsSheet {
  private readonly dialogRef = inject<MatDialogRef<ClearNotificationsSheet, boolean>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<ClearNotificationsSheet, boolean>>(MatBottomSheetRef, { optional: true });
  protected readonly data =
    inject<ClearData | null>(MAT_DIALOG_DATA, { optional: true }) ?? inject<ClearData>(MAT_BOTTOM_SHEET_DATA);

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean, data: ClearData): Observable<boolean> {
    const closed = phone
      ? sheet
          .open<ClearNotificationsSheet, ClearData, boolean>(ClearNotificationsSheet, {
            data,
            ariaLabel: 'Clear all notifications?',
            autoFocus: 'dialog', // not the red button (an accidental Enter)
          })
          .afterDismissed()
      : dialog
          .open<ClearNotificationsSheet, ClearData, boolean>(ClearNotificationsSheet, {
            data,
            width: '440px',
            maxWidth: 'calc(100vw - 32px)',
            ariaLabelledBy: 'clear-notifications-title',
            autoFocus: 'dialog',
          })
          .afterClosed();
    return closed.pipe(map((yes) => yes === true));
  }

  protected close(yes: boolean): void {
    this.dialogRef?.close(yes);
    this.sheetRef?.dismiss(yes);
  }
}
