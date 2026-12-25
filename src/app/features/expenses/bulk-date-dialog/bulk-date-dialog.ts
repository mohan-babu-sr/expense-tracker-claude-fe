import { Component, inject } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { EARLIEST_DATE, fromIsoDate, toIsoDate } from '../../../shared/utils/date.utils';

export interface BulkDateData {
  count: number;
}

/** R58 AC3: "Change date" for the selected expenses → the new date (`YYYY-MM-DD`), or undefined. Never in the future. */
@Component({
  selector: 'app-bulk-date-dialog',
  standalone: false,
  templateUrl: './bulk-date-dialog.html',
  styleUrl: './bulk-date-dialog.scss',
})
export class BulkDateDialog {
  protected readonly data = inject<BulkDateData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<BulkDateDialog, string>>(MatDialogRef);
  protected readonly today = new Date();
  protected readonly minDate = fromIsoDate(EARLIEST_DATE);
  protected readonly date = new FormControl<Date | null>(null, Validators.required);

  static open(dialog: MatDialog, data: BulkDateData): Observable<string | undefined> {
    return dialog.open<BulkDateDialog, BulkDateData, string>(BulkDateDialog, { data, width: '360px', autoFocus: 'first-tabbable' }).afterClosed();
  }

  protected save(): void {
    const d = this.date.value;
    if (this.date.invalid || !d) {
      this.date.markAsTouched();
      return;
    }
    this.ref.close(toIsoDate(d));
  }
}
