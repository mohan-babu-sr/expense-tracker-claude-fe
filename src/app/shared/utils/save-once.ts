import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialogRef } from '@angular/material/dialog';
import { RefreshService } from '../../core/services/refresh.service';
import { newRequestId } from './request-id';

export interface SaveOnce {
  /** The new record's id: the same for every try of this window. */
  readonly id: string;
  /** Call it when saving failed (the window shows the message itself). */
  failed(err: HttpErrorResponse): void;
}

/**
 * v19.5 (R103, design §62): for a window that adds something. When the answer to a save gets lost, Save again makes no second record. Closed
 * without a result after such an error → the page behind loads again. Call it in a field.
 */
export function saveOnce(): SaveOnce {
  const dialog = inject(MatDialogRef, { optional: true });
  const sheet = inject(MatBottomSheetRef, { optional: true });
  const refresher = inject(RefreshService);
  /** The record may be there although this window never heard. */
  let maybeSaved = false;
  (dialog?.afterClosed() ?? sheet!.afterDismissed()).subscribe((result) => {
    if (maybeSaved && !result) refresher.refresh();
  });
  return {
    id: newRequestId(),
    failed: (err) => {
      const already = err.error?.code === 'ALREADY_SAVED';
      if (already || err.status === 0 || err.status >= 500) maybeSaved = true;
      if (already) {
        dialog?.close();
        sheet?.dismiss();
      }
    },
  };
}
