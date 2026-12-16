import { Component, ElementRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';

export interface FirstRunData {
  groupName: string;
}

/** What the sheet closed with: 'salary' = the last page's "Enter salary"; undefined = Skip / Later / closed. */
export type FirstRunResult = 'salary' | undefined;

const PAGES = 3;

/**
 * v16.2 "How a month works" (R67 AC1, design §31.9, board 1.12): shown once after creating a group. Three pages —
 * the month sum, everyone adds, start with your salary. A bottom sheet on the phone, a dialog elsewhere (like
 * Customise). The page title takes focus on a page change, so a screen reader reads the new page.
 * v16.9 (R74 AC12): also opened from Settings › Help & about, so it lives in SharedModule.
 */
@Component({
  selector: 'app-first-run-sheet',
  standalone: false,
  templateUrl: './first-run-sheet.html',
  styleUrl: './first-run-sheet.scss',
})
export class FirstRunSheet {
  private readonly dialogRef = inject(MatDialogRef<FirstRunSheet, FirstRunResult>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<FirstRunSheet, FirstRunResult>, { optional: true });
  protected readonly data: FirstRunData =
    inject<FirstRunData | null>(MAT_DIALOG_DATA, { optional: true }) ??
    inject<FirstRunData>(MAT_BOTTOM_SHEET_DATA);

  /** The dialog (tablet / laptop) has no sheet padding around it → a little more room inside. */
  protected readonly inDialog = !!this.dialogRef;
  protected readonly page = signal(0);
  protected readonly pages = Array.from({ length: PAGES }, (_, i) => i);
  private readonly title = viewChild<ElementRef<HTMLElement>>('pageTitle');

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean, data: FirstRunData): Observable<FirstRunResult> {
    const label = 'How a month works';
    return phone
      ? sheet.open<FirstRunSheet, FirstRunData, FirstRunResult>(FirstRunSheet, { data, ariaLabel: label }).afterDismissed()
      : dialog
          .open<FirstRunSheet, FirstRunData, FirstRunResult>(FirstRunSheet, {
            data,
            ariaLabel: label,
            width: '480px',
            maxWidth: 'calc(100vw - 32px)',
          })
          .afterClosed();
  }

  constructor() {
    let first = true;
    effect(() => {
      this.page();
      if (first) {
        first = false;
        return;
      }
      untracked(() => queueMicrotask(() => this.title()?.nativeElement.focus()));
    });
  }

  protected next(): void {
    if (this.page() < PAGES - 1) this.page.update((p) => p + 1);
    else this.close('salary');
  }

  /** Page 1: "Later" closes; later pages: one back. */
  protected back(): void {
    if (this.page() === 0) this.close(undefined);
    else this.page.update((p) => p - 1);
  }

  protected close(result: FirstRunResult): void {
    this.dialogRef?.close(result);
    this.sheetRef?.dismiss(result);
  }
}
