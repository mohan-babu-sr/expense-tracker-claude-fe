import { Directive, Signal, WritableSignal, signal } from '@angular/core';
import type { PadKey } from '../amount-pad/amount-pad';

/** The amount of a form, as far as its shell needs it: the shell draws the pad, the amount takes the keys. */
export interface PadTarget {
  press(key: PadKey): void;
  leave(): void;
}

/**
 * What the rows and the amount of a form share (v24.0, R119, design §78.2): which row is open, whether the number pad is up.
 * Rows find it through their parent element, so a form only writes its rows inside one of the shells:
 * `app-form-page` (long forms), `app-form-sheet` (short forms) or `appFormInline` (Add several).
 */
@Directive()
export abstract class FormShell {
  /** The one open row, or null. */
  readonly open: WritableSignal<object | null> = signal(null);
  readonly padOpen = signal(false);
  readonly pad = signal<PadTarget | null>(null);
  /** A row's choices come in a sheet of their own instead of inside the row (long forms on the phone). */
  abstract readonly choicesInSheet: Signal<boolean>;
  /** Saving: nothing can be changed. */
  abstract readonly locked: Signal<boolean>;

  closePad(): void {
    this.padOpen.set(false);
    this.pad()?.leave();
  }
}
