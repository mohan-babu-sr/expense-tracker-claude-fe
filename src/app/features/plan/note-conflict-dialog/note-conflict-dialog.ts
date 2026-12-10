import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';
import { MonthNote } from '../../../shared/models';

export type NoteConflictChoice = 'theirs' | 'mine';

/**
 * R44 AC6 (design §22.5): someone else saved the note after you opened it. Nothing is lost silently — the user
 * picks: load their version (yours is dropped) or keep yours (overwrites theirs). Esc / backdrop = can't close:
 * the sheet must end up in a known state.
 */
@Component({
  selector: 'app-note-conflict-dialog',
  standalone: false,
  templateUrl: './note-conflict-dialog.html',
  styleUrl: './note-conflict-dialog.scss',
})
export class NoteConflictDialog {
  protected readonly note = inject<MonthNote>(MAT_DIALOG_DATA);

  static open(dialog: MatDialog, theirs: MonthNote): Observable<NoteConflictChoice> {
    return dialog
      .open<NoteConflictDialog, MonthNote, NoteConflictChoice>(NoteConflictDialog, {
        data: theirs,
        width: '420px',
        maxWidth: 'calc(100vw - 32px)',
        disableClose: true,
        autoFocus: 'dialog',
      })
      .afterClosed()
      .pipe(map((c) => c ?? 'theirs'));
  }
}
