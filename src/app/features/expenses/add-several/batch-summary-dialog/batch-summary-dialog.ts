import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';

/** One expense as it will be saved. */
export interface SummaryLine {
  /** 1-based, as on the cards. */
  n: number;
  shop: string;
  category: string;
  /** "Today", "Yesterday", "Mon, 7 Dec" */
  day: string;
  paidBy: string;
  payment: string;
  amount: string;
}

export interface BatchSummaryData {
  lines: SummaryLine[];
  /** "3 expenses · 2 days" */
  counts: string;
  total: string;
}

/**
 * Add several on the phone (T207): before anything is saved, every expense in one list with the total — the cards
 * show one at a time, so this is the moment to see them all. "Save N expenses" or "Back to edit".
 */
@Component({
  selector: 'app-batch-summary-dialog',
  standalone: false,
  templateUrl: './batch-summary-dialog.html',
  styleUrl: './batch-summary-dialog.scss',
})
export class BatchSummaryDialog {
  protected readonly data = inject<BatchSummaryData>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<BatchSummaryDialog, boolean>>(MatDialogRef);

  static open(dialog: MatDialog, data: BatchSummaryData): Observable<boolean> {
    return dialog
      .open<BatchSummaryDialog, BatchSummaryData, boolean>(BatchSummaryDialog, {
        data,
        width: '480px',
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 'calc(100dvh - 48px)',
        autoFocus: 'dialog',
      })
      .afterClosed()
      .pipe(map((ok) => ok === true));
  }
}
