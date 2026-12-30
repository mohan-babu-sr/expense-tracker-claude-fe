import { Injectable, inject } from '@angular/core';
import { Observable, filter } from 'rxjs';
import { Label } from '../../models';
import { FormWindow } from '../form/form-window';
import { LabelForm, LabelFormData } from './label-form';

/** Opens the form for a label or a trip. Emits only after saving. */
@Injectable({ providedIn: 'root' })
export class LabelFormService {
  private readonly forms = inject(FormWindow);

  open(data: LabelFormData): Observable<Label> {
    return this.forms
      .open<LabelForm, LabelFormData, Label>(LabelForm, { data, label: data.trip ? 'Trip or event' : 'Label', start: 'text' })
      .pipe(filter((l) => !!l));
  }
}
