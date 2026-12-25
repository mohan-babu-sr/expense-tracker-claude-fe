import { Component, computed, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { Change } from '../../../shared/models';
import { dayLabel, timeOf } from '../../../shared/utils/ist-time';
import { maskAmounts } from '../../../shared/utils/privacy';

/** One change with everything it says (v19.6, R104 AC8, design §63.2). A bottom sheet on the phone, a dialog elsewhere. */
@Component({
  selector: 'app-change-details',
  standalone: false,
  templateUrl: './change-details.html',
  styleUrl: './change-details.scss',
})
export class ChangeDetails {
  private readonly dialogRef = inject(MatDialogRef<ChangeDetails>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<ChangeDetails>, { optional: true });
  private readonly item: Change = inject<Change | null>(MAT_DIALOG_DATA, { optional: true }) ?? inject<Change>(MAT_BOTTOM_SHEET_DATA);

  protected readonly title = `${this.item.who} ${this.item.what}`;
  protected readonly deleted = this.item.action === 'deleted';
  protected readonly rows = computed(() => [
    { label: 'When', value: `${dayLabel(this.item.at)}, ${timeOf(this.item.at)}` },
    ...this.item.details.map(({ label, value }) => ({ label, value: maskAmounts(value) })),
  ]);

  static open(popups: ResponsiveDialogService, item: Change): void {
    popups.open(ChangeDetails, { data: item, label: `${item.who} ${item.what}`, labelledBy: 'change-details-title', width: '480px', autoFocus: 'dialog', sheetAutoFocus: 'dialog' });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
