import { Signal, effect, inject } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';

/**
 * v19.2 (R100 AC3): while a window saves, Escape and a click beside it don't close it — if saving fails, what was typed is still
 * there. Call it in the constructor or a field; its own Cancel / close buttons need `[disabled]="saving()"`.
 */
export function lockWhileSaving(saving: Signal<boolean>): void {
  const ref = inject(MatDialogRef, { optional: true });
  effect(() => {
    if (ref) ref.disableClose = saving();
  });
}
