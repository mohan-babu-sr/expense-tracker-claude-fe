import { ChangeDetectorRef, Directive, effect, inject, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';

/**
 * v20.3 (R111 AC3, design §70.3): components are redrawn only when a signal or input they show changes, or after an
 * event in them (OnPush). A form is neither: `form.invalid` or an error set by the server's answer would stay as it was.
 * This sits on every `[formGroup]` / `[formControl]` by itself and marks the component when the form's value,
 * status or touched state changes.
 */
// eslint-disable-next-line @angular-eslint/directive-selector -- it must sit on Angular's own form bindings
@Directive({ selector: '[formGroup],[formControl],app-form-sheet[form],app-form-page[form]', standalone: false })
export class FormRedrawDirective {
  // The same bindings as Angular's own form directives, read here as well.
  readonly formGroup = input<AbstractControl | null>(null);
  readonly formControl = input<AbstractControl | null>(null);
  /** The shells of v24.0 take the form as `form`. */
  readonly form = input<AbstractControl | undefined>();

  constructor() {
    const view = inject(ChangeDetectorRef);
    effect((onCleanup) => {
      const events = (this.formGroup() ?? this.formControl() ?? this.form())?.events.subscribe(() => view.markForCheck());
      onCleanup(() => events?.unsubscribe());
    });
  }
}
