import { Directive, signal } from '@angular/core';
import { LayoutService } from '../../../core/services/layout.service';
import { inject } from '@angular/core';
import { FormShell } from './form-shell';

/** Rows and an amount that stand on a page, not in a window (Add several on tablet and laptop, design §78.7). */
@Directive({ selector: '[appFormInline]', standalone: false, exportAs: 'formInline', providers: [{ provide: FormShell, useExisting: FormInline }] })
export class FormInline extends FormShell {
  readonly choicesInSheet = inject(LayoutService).isPhone;
  readonly locked = signal(false).asReadonly();
}
