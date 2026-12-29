import { Component, ViewEncapsulation, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { filter, map, merge, Observable } from 'rxjs';
import { Expense } from '../../models';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { ExpenseFormComponent, ExpenseFormData } from '../expense-form/expense-form';

export type { ExpenseFormData, ExpensePrefill } from '../expense-form/expense-form';

/** v17.1 (R76 AC2): what an opened expense's window ends with — saved, or one of its two other buttons. */
export type ExpenseOpenResult = { saved: Expense } | { addAgain: Expense } | { delete: Expense };
type CloseValue = Expense | Exclude<ExpenseOpenResult, { saved: Expense }>;

/**
 * The window of the expense form (R1, R3; v23.0, R115, design §74.3): full screen on the phone, a centred window of a fixed size
 * elsewhere. Open it with the static helpers:
 *
 *   ExpenseFormDialog.open(dialog, fullScreen, { prefill }).subscribe(saved => …)
 *
 * No style encapsulation: the size belongs to the overlay pane around this component (class `expense-dialog`).
 */
@Component({
  selector: 'app-expense-form-dialog',
  standalone: false,
  encapsulation: ViewEncapsulation.None,
  template: `<app-expense-form
    [data]="data"
    (saved)="dialogRef.close($event)"
    (cancelled)="leave()"
    (addAgain)="dialogRef.close({ addAgain: $event })"
    (deleteRequested)="dialogRef.close({ delete: $event })"
  />`,
  styleUrl: './expense-form-dialog.scss',
})
export class ExpenseFormDialog {
  protected readonly data = inject<ExpenseFormData>(MAT_DIALOG_DATA);
  protected readonly dialogRef = inject<MatDialogRef<ExpenseFormDialog, CloseValue>>(MatDialogRef);
  private readonly dialog = inject(MatDialog);
  private readonly form = viewChild.required(ExpenseFormComponent);
  private asking = false;

  constructor() {
    // Esc and a click beside the window come here (disableClose): Esc closes an open row first, a saving form stays.
    this.dialogRef
      .keydownEvents()
      .pipe(filter((e) => e.key === 'Escape'), takeUntilDestroyed())
      .subscribe((e) => {
        e.preventDefault();
        if (!this.form().escape()) this.leave();
      });
    merge(this.dialogRef.backdropClick()).pipe(takeUntilDestroyed()).subscribe(() => this.leave());
  }

  /** ✕, Esc, beside it. An edit with unsaved changes asks first (R57 AC3, design §74.6). */
  protected leave(): void {
    const form = this.form();
    if (form.saving() || this.asking) return;
    if (!this.data.expense || !form.hasUnsavedChanges()) {
      this.dialogRef.close();
      return;
    }
    this.asking = true;
    ConfirmDialog.open(this.dialog, {
      title: 'Discard changes?',
      message: 'What you changed in this expense is not saved.',
      confirmText: 'Discard',
      cancelText: 'Keep editing',
    }).subscribe((discard) => {
      this.asking = false;
      if (discard) this.dialogRef.close();
    });
  }

  /** Emits the saved expense, or undefined. Without `openedActions` the window only ever closes with one of these. */
  static open(dialog: MatDialog, fullScreen: boolean, data: ExpenseFormData = {}): Observable<Expense | undefined> {
    return ExpenseFormDialog.show(dialog, fullScreen, { ...data, openedActions: false }) as Observable<Expense | undefined>;
  }

  /** v17.1 (R76 AC2): open an existing expense with Add again / Delete in its footer. */
  static openExisting(dialog: MatDialog, fullScreen: boolean, expense: Expense): Observable<ExpenseOpenResult | undefined> {
    return ExpenseFormDialog.show(dialog, fullScreen, { expense, openedActions: true }).pipe(
      map((r) => (!r ? undefined : 'addAgain' in r || 'delete' in r ? r : { saved: r })),
    );
  }

  private static show(dialog: MatDialog, fullScreen: boolean, data: ExpenseFormData): Observable<CloseValue | undefined> {
    const config: MatDialogConfig<ExpenseFormData> = fullScreen
      ? {
          width: '100vw',
          maxWidth: '100vw',
          height: '100dvh',
          panelClass: ['full-screen-dialog', 'slide-up-dialog'], // R38 AC5: slides up (styles.scss)
          enterAnimationDuration: '0ms', // Material's own scale-in would fight the slide
          // The amount brings up the number pad (R115 AC5): only for a new expense without one, and never over the salary.
          autoFocus: data.expense || data.prefill?.amount || data.salaryMonth ? 'dialog' : '#expense-amount',
        }
      : {
          panelClass: 'expense-dialog',
          // A touch screen's keyboard would cover half of the window before it was seen.
          autoFocus: !matchMedia('(hover: hover)').matches ? 'dialog' : data.salaryMonth ? '.salary input' : '#expense-amount',
        };
    return dialog
      .open<ExpenseFormDialog, ExpenseFormData, CloseValue>(ExpenseFormDialog, { ...config, data, disableClose: true, ariaLabelledBy: 'expense-form-title' })
      .afterClosed();
  }
}
