import { Injector } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MoreSheet } from './more-sheet';
// The module is imported for its side effect: it puts MoreSheet's template scope into this lazy chunk.
import './more-sheet-module';

/**
 * v16.3 (R68 AC1, design §31.10): the phone bar's More. The bottom nav (CoreModule, main bundle) loads THIS file with
 * import() on the first tap — MatBottomSheet and the sheet stay out of the first page load (same as the Add button).
 */
export function openMoreSheet(injector: Injector): MatBottomSheetRef<MoreSheet> {
  return injector.get(MatBottomSheet).open(MoreSheet, { ariaLabel: 'More', panelClass: 'more-sheet-panel' });
}
