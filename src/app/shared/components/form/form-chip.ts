import { Component, TemplateRef, booleanAttribute, computed, contentChild, inject, input, viewChild } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { FormShell } from './form-shell';

/**
 * Something optional of a long form (R115 AC10, R119): "+ Note" until it is filled in, then what it holds. On the phone it opens a sheet,
 * elsewhere it unfolds above the buttons. Put it into `<div class="extras"><div class="extras__chips">`; its content is an `<ng-template>`.
 */
@Component({
  selector: 'app-form-chip',
  standalone: false,
  templateUrl: './form-chip.html',
  styleUrl: './form-chip.scss',
})
export class FormChip {
  readonly label = input.required<string>();
  readonly value = input('');
  readonly icon = input('notes');
  /** The sheet needs a "Done" (typing); without it a choice closes it with `close()`. */
  readonly done = input(false, { transform: booleanAttribute });
  /** What gets the focus when it opens. */
  readonly focus = input('button');

  protected readonly shell = inject(FormShell);
  private readonly sheets = inject(MatBottomSheet);
  protected readonly content = contentChild.required<TemplateRef<unknown>>(TemplateRef);
  private readonly sheetTpl = viewChild.required<TemplateRef<unknown>>('sheetTpl');
  private sheet?: MatBottomSheetRef<unknown>;
  protected readonly isOpen = computed(() => this.shell.open() === this);

  protected tap(): void {
    this.shell.padOpen.set(false);
    if (this.shell.choicesInSheet()) {
      this.sheet = this.sheets.open(this.sheetTpl(), { ariaLabel: this.label(), autoFocus: this.focus() });
      this.sheet.afterDismissed().subscribe(() => (this.sheet = undefined));
    } else this.shell.open.set(this.isOpen() ? null : this);
  }

  close(): void {
    if (this.sheet) this.sheet.dismiss();
    else if (this.isOpen()) this.shell.open.set(null);
  }
}
