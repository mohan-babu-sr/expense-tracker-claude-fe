import { Injectable, inject } from '@angular/core';
import { Observable, filter } from 'rxjs';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { Label } from '../../models';
import { LabelForm, LabelFormData } from './label-form';

/** Opens the form for a label or a trip. Emits only after saving. */
@Injectable({ providedIn: 'root' })
export class LabelFormService {
  private readonly popups = inject(ResponsiveDialogService);

  open(data: LabelFormData): Observable<Label> {
    return this.popups
      .open<LabelForm, LabelFormData, Label>(LabelForm, {
        data,
        label: data.trip ? 'Trip or event' : 'Label',
        labelledBy: 'label-form-title',
        width: '460px',
      })
      .pipe(filter((l) => !!l));
  }
}
