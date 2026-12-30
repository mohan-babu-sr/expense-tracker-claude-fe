import { Component, ViewEncapsulation, booleanAttribute, input, output, signal } from '@angular/core';
import { FormShell } from './form-shell';
import { PopupShell } from './popup-shell';

/**
 * A short form (v24.0, R119 AC4, design §78.3): one sheet on the phone, one small window elsewhere; rows open in place. Title and
 * buttons stay, the middle scrolls. On the phone the number pad takes the place of the rows until Done. Open it with `FormWindow`.
 * No style encapsulation: the rows belong to the form that uses it. Every rule sits under `app-form-sheet`.
 */
@Component({
  selector: 'app-form-sheet',
  standalone: false,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './form-sheet.html',
  styleUrl: './form-sheet.scss',
  providers: [{ provide: FormShell, useExisting: FormSheet }],
})
export class FormSheet extends PopupShell {
  readonly choicesInSheet = signal(false).asReadonly();
  /** A quiet second button beside Save (Filters). */
  readonly clearLabel = input('');
  readonly clear = output<void>();
  /** No Save: nothing to save here ("All categories have a budget"). */
  readonly noSave = input(false, { transform: booleanAttribute });
}
