import { ComponentType } from '@angular/cdk/portal';
import { Injectable, inject } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { LayoutService } from '../../../core/services/layout.service';
import { FORM_TITLE_ID } from './popup-shell';

export interface FormWindowOptions<D> {
  /** What a screen reader says when the phone's sheet opens. */
  label: string;
  data?: D;
  /** A long form (`app-form-page`); else a short one (`app-form-sheet`). */
  long?: boolean;
  /** A short form in two columns from 720 px (Category). */
  wide?: boolean;
  /**
   * Where the typing starts: a new one starts with the amount (the phone's long forms bring up the number pad), others with their first
   * text. Never on a touch screen for a text: its keyboard would cover the form before it was seen.
   */
  start?: 'amount' | 'text';
}

/** Opens the forms of v24.0 (R119, design §78.3). Every way of closing goes through the form's shell (`disableClose`). */
@Injectable({ providedIn: 'root' })
export class FormWindow {
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);

  open<C, D = undefined, R = void>(component: ComponentType<C>, { label, data, long, wide, start }: FormWindowOptions<D>): Observable<R | undefined> {
    const phone = this.layout.isPhone();
    const mouse = this.layout.hasHover() && !phone;
    const autoFocus = start === 'amount' && (mouse || (phone && long)) ? 'app-form-amount input' : start === 'text' && mouse ? 'app-form-text-row input' : 'dialog';
    // Material keeps one bottom sheet: a second would close the first with what was typed (the salary question over Mark done). It opens
    // as a small window over it.
    if (phone && !long && !this.sheet._openedBottomSheetRef) {
      return this.sheet.open<C, D, R>(component, { data, ariaLabel: label, autoFocus, disableClose: true, panelClass: 'form-sheet' }).afterDismissed();
    }
    return this.dialog
      .open<C, D, R>(component, {
        data,
        autoFocus,
        disableClose: true,
        ariaLabelledBy: FORM_TITLE_ID,
        ...(phone && long
          ? { width: '100vw', maxWidth: '100vw', height: '100dvh', panelClass: ['full-screen-dialog', 'slide-up-dialog'], enterAnimationDuration: '0ms' }
          : long
            ? { panelClass: 'form-window' }
            : { maxWidth: 'calc(100vw - 32px)', panelClass: wide ? ['form-small', 'form-wide'] : 'form-small' }),
      })
      .afterClosed();
  }
}
