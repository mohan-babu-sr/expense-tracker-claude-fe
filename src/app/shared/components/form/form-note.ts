import { Component, input } from '@angular/core';
import { FormControl } from '@angular/forms';

/** The note of a long form, in its chip. */
@Component({
  selector: 'app-form-note',
  standalone: false,
  template: `<textarea class="note" aria-label="Note" maxlength="200" rows="3" [placeholder]="placeholder()" [formControl]="control()"></textarea>
    <p class="note__count">{{ control().value?.length ?? 0 }} / 200</p>`,
  styleUrl: './form-note.scss',
})
export class FormNote {
  readonly control = input.required<FormControl<string | null>>();
  readonly placeholder = input('');
}
