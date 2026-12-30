import { Component, TemplateRef, ViewEncapsulation, contentChild } from '@angular/core';
import { FormShell } from './form-shell';
import { PopupShell } from './popup-shell';

/**
 * A long form (v24.0, R119 AC3, design §78.3): full screen on the phone, a two-part window on tablet and laptop, as Add expense.
 * Write the `app-form-amount` and the rows in it; optional things (Note) as `<ng-template #extras>`. Open it with `FormWindow`.
 * No style encapsulation: the rows belong to the form that uses it. Every rule sits under `app-form-page`.
 */
@Component({
  selector: 'app-form-page',
  standalone: false,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './form-page.html',
  styleUrl: './form-page.scss',
  providers: [{ provide: FormShell, useExisting: FormPage }],
})
export class FormPage extends PopupShell {
  readonly choicesInSheet = this.phone;
  protected readonly extras = contentChild<TemplateRef<unknown>>('extras');
}
