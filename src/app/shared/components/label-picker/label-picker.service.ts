import { Injectable, inject } from '@angular/core';
import { Observable, filter } from 'rxjs';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { LabelPicker, LabelPickerData, LabelPickerResult } from './label-picker';

/** Opens the label list: sheet on the phone, dialog elsewhere. Emits only after Done. */
@Injectable({ providedIn: 'root' })
export class LabelPickerService {
  private readonly popups = inject(ResponsiveDialogService);

  open(data: LabelPickerData): Observable<LabelPickerResult> {
    return this.popups
      .open<LabelPicker, LabelPickerData, LabelPickerResult>(LabelPicker, {
        data,
        label: 'Labels',
        labelledBy: 'label-picker-title',
        sheetAutoFocus: 'dialog', // the search field would open the keyboard over the list
      })
      .pipe(filter((r) => !!r));
  }
}
