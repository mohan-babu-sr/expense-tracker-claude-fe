import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { duplicateMessage } from '../../../../shared/components/expense-form/duplicate-message';
import { BatchDuplicate } from '../../../../shared/models';

/** One line: the row as the user sees it, and what it looks like. */
export interface DuplicateLine {
  /** 1-based, as on screen. */
  rowNumber: number;
  /** "₹1,200 · Swiggy · 3 Dec" */
  summary: string;
  duplicate: BatchDuplicate;
  /** When the match is another row of the page: its number on screen. */
  sameAsRow?: number;
}

export type DuplicatesChoice = 'all' | 'skip' | 'back';

/**
 * Add several, possible duplicates (R55 AC6, R30): every suspicious row in one list — "Row 4 · ₹1,200 · Swiggy ·
 * 3 Dec — Priya added ₹1,200 · Swiggy today at 10:42" — with Add all anyway, Skip these (n) or Back to edit.
 */
@Component({
  selector: 'app-batch-duplicates-dialog',
  standalone: false,
  templateUrl: './batch-duplicates-dialog.html',
  styleUrl: './batch-duplicates-dialog.scss',
})
export class BatchDuplicatesDialog {
  protected readonly lines = inject<DuplicateLine[]>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<BatchDuplicatesDialog, DuplicatesChoice>>(MatDialogRef);

  protected why(line: DuplicateLine): string {
    return line.sameAsRow ? `Same as row ${line.sameAsRow}` : duplicateMessage(line.duplicate.match);
  }

  static open(dialog: MatDialog, lines: DuplicateLine[]): Observable<DuplicatesChoice> {
    return new Observable<DuplicatesChoice>((subscriber) => {
      const sub = dialog
        .open<BatchDuplicatesDialog, DuplicateLine[], DuplicatesChoice>(BatchDuplicatesDialog, {
          data: lines,
          width: '560px',
          maxWidth: 'calc(100vw - 32px)',
        })
        .afterClosed()
        .subscribe((choice) => {
          subscriber.next(choice ?? 'back'); // Esc / backdrop = Back to edit
          subscriber.complete();
        });
      return () => sub.unsubscribe();
    });
  }
}
