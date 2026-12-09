import { Component, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { Observable } from 'rxjs';
import { Tool, ToolbarState, isToolDisabled } from '../rich-text-tools';

export interface FormatSheetData {
  groups: Tool[][];
  /** v13.4 (UX-PLAN-004): one name per group, read out by screen readers. */
  groupLabels: string[];
  /** Snapshot when the panel opened — the cursor can't move while it is open. */
  state: ToolbarState;
}

/**
 * v13.1 (R44 AC3, design §22.4): every formatting option for the phone, as a panel from the bottom — replaces the
 * sideways-scrolling bar. Picking an option closes the panel and hands the tool back; the editor runs it, so this
 * component never touches Tiptap.
 */
@Component({
  selector: 'app-format-sheet',
  standalone: false,
  templateUrl: './format-sheet.html',
  styleUrl: './format-sheet.scss',
})
export class FormatSheet {
  protected readonly data = inject<FormatSheetData>(MAT_BOTTOM_SHEET_DATA);
  private readonly ref = inject<MatBottomSheetRef<FormatSheet, Tool>>(MatBottomSheetRef);

  static open(sheet: MatBottomSheet, data: FormatSheetData): Observable<Tool | undefined> {
    return sheet
      .open<FormatSheet, FormatSheetData, Tool>(FormatSheet, {
        data,
        ariaLabel: 'Formatting',
        restoreFocus: false, // the editor takes focus back at the cursor when a tool runs
        autoFocus: 'dialog',
      })
      .afterDismissed();
  }

  protected disabled(tool: Tool): boolean {
    return isToolDisabled(tool, this.data.state);
  }

  protected pick(tool: Tool): void {
    this.ref.dismiss(tool);
  }

  protected close(): void {
    this.ref.dismiss();
  }
}
