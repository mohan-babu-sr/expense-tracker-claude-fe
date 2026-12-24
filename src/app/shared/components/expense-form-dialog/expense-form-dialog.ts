import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { map, Observable } from 'rxjs';
import { Expense } from '../../models';
import { ExpenseFormData } from '../expense-form/expense-form';

// Existing imports keep working (the form's types moved with it in v14.2, T192).
export { duplicateMessage, QUICK_AMOUNTS } from '../expense-form/expense-form';
export type { ExpenseFormData, ExpensePrefill } from '../expense-form/expense-form';

/** v17.1 (R76 AC2): what an opened expense's window ends with — saved, or one of its two other buttons. */
export type ExpenseOpenResult = { saved: Expense } | { addAgain: Expense } | { delete: Expense };

/**
 * Add / edit expense in a window (R1, R3) — a thin shell around ExpenseFormComponent (v14.2, T192, design §25.10).
 * Open with the static helper so laptop gets a dialog and the phone a full-screen sheet (R1 AC4):
 *
 *   ExpenseFormDialog.open(dialog, fullScreen, { expense }).subscribe(saved => …)
 */
@Component({
  selector: 'app-expense-form-dialog',
  standalone: false,
  template: `<app-expense-form
    [data]="data"
    (saved)="dialogRef.close($event)"
    (cancelled)="dialogRef.close()"
    (busy)="dialogRef.disableClose = $event"
    (addAgain)="dialogRef.close({ addAgain: $event })"
    (deleteRequested)="dialogRef.close({ delete: $event })"
  />`,
  styleUrl: './expense-form-dialog.scss',
})
export class ExpenseFormDialog {
  protected readonly data = inject<ExpenseFormData>(MAT_DIALOG_DATA);
  protected readonly dialogRef = inject<MatDialogRef<ExpenseFormDialog, Expense | Exclude<ExpenseOpenResult, { saved: Expense }>>>(MatDialogRef);

  /**
   * Laptop: 720px dialog — wide enough for the 2-column grid (R1 AC5 v8.3; was 520px, one column).
   * Phone: full-screen (R1 AC4, design §5) — v14.0 (R45 AC3): `fullScreen` = LayoutService.fullScreenForms (< 600px);
   * tablets get the centred dialog. Emits the saved expense.
   */
  static open(dialog: MatDialog, fullScreen: boolean, data: ExpenseFormData = {}): Observable<Expense | undefined> {
    // Without `openedActions` the window only ever closes with a saved expense (or nothing).
    return ExpenseFormDialog.show(dialog, fullScreen, { ...data, openedActions: false }) as Observable<Expense | undefined>;
  }

  /** v17.1 (R76 AC2): open an existing expense with Add again / Delete in its footer. */
  static openExisting(dialog: MatDialog, fullScreen: boolean, expense: Expense): Observable<ExpenseOpenResult | undefined> {
    return ExpenseFormDialog.show(dialog, fullScreen, { expense, openedActions: true }).pipe(
      map((r) => (!r ? undefined : 'addAgain' in r || 'delete' in r ? r : { saved: r })),
    );
  }

  private static show(
    dialog: MatDialog,
    fullScreen: boolean,
    data: ExpenseFormData,
  ): Observable<Expense | Exclude<ExpenseOpenResult, { saved: Expense }> | undefined> {
    const config: MatDialogConfig<ExpenseFormData> = fullScreen
      ? {
          data,
          width: '100vw',
          maxWidth: '100vw',
          height: '100dvh',
          panelClass: ['full-screen-dialog', 'slide-up-dialog'], // R38 AC5: slides up (styles.scss)
          enterAnimationDuration: '0ms', // Material's own scale-in would fight the slide
        }
      : { data, width: '720px', maxWidth: 'calc(100vw - 32px)' };
    return dialog
      .open<ExpenseFormDialog, ExpenseFormData, Expense | Exclude<ExpenseOpenResult, { saved: Expense }>>(ExpenseFormDialog, {
        ...config,
        autoFocus: 'first-tabbable',
      })
      .afterClosed();
  }
}
