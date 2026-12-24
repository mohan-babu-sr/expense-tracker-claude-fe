import { ComponentType } from '@angular/cdk/portal';
import { Injectable, inject } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { LayoutService } from './layout.service';

export interface PopupOptions<D> {
  /** What a screen reader says when it opens. */
  label: string;
  /** Id of the title inside the popup: the dialog is named by it instead of `label`. */
  labelledBy?: string;
  data?: D;
  /** Of the dialog; a sheet takes the screen's width. */
  width?: string;
  /** Where the focus goes. `dialog` = the popup itself: read first, then decide. */
  autoFocus?: string;
  /** The same for the sheet; without it Material's default. */
  sheetAutoFocus?: string;
  /** A dialog on the phone too. */
  dialogOnly?: boolean;
}

/**
 * One popup, two shapes (v18.7, R94 AC3, design §54.1): a bottom sheet on the phone, a centred dialog on wider screens.
 * It opens at once; the result comes when it closes (undefined = closed without one). Components opened here are made
 * by the root injector, so they can't use services that only a lazy module provides.
 */
@Injectable({ providedIn: 'root' })
export class ResponsiveDialogService {
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);

  open<C, D = undefined, R = void>(component: ComponentType<C>, options: PopupOptions<D>): Observable<R | undefined> {
    const { label, labelledBy, data, width = '440px', autoFocus, sheetAutoFocus, dialogOnly } = options;
    if (this.layout.isPhone() && !dialogOnly) {
      return this.sheet
        .open<C, D, R>(component, { data, ariaLabel: label, ...(sheetAutoFocus && { autoFocus: sheetAutoFocus }) })
        .afterDismissed();
    }
    return this.dialog
      .open<C, D, R>(component, {
        data,
        width,
        maxWidth: 'calc(100vw - 32px)',
        ...(labelledBy ? { ariaLabelledBy: labelledBy } : { ariaLabel: label }),
        ...(autoFocus && { autoFocus }),
      })
      .afterClosed();
  }
}
