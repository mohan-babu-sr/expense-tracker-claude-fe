import { Component, ElementRef, booleanAttribute, inject, input, viewChild } from '@angular/core';
import { FormControl } from '@angular/forms';
import { FormShell } from './form-shell';

let nextId = 0;

/** A text typed in its row: name, reason, note, PIN (v24.0, R119 AC1, design §78.2). A tap anywhere in the row starts typing. */
@Component({
  selector: 'app-form-text-row',
  standalone: false,
  templateUrl: './form-text-row.html',
  styleUrl: './form-text-row.scss',
})
export class FormTextRow {
  readonly label = input.required<string>();
  readonly control = input.required<FormControl<string | null>>();
  readonly icon = input('edit');
  readonly placeholder = input('Optional');
  readonly error = input('');
  readonly hint = input('');
  readonly max = input<number | null>(null);
  readonly autocomplete = input('off');
  /** A PIN: dots and the number keyboard. */
  readonly pin = input(false, { transform: booleanAttribute });
  /** Digits or an amount in a text row: the number keyboard. */
  readonly keys = input<'numeric' | 'decimal' | null>(null);
  readonly fieldId = input(`form-text-${nextId++}`);

  protected readonly shell = inject(FormShell, { optional: true });
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  focus(): void {
    this.field().nativeElement.focus();
  }

  protected started(): void {
    this.shell?.padOpen.set(false);
    this.shell?.open.set(null);
  }

  /** Enter: done with this text on the phone; elsewhere it saves, as in any form. */
  protected enter(event: Event): void {
    if (matchMedia('(hover: hover)').matches) return;
    event.preventDefault();
    this.field().nativeElement.blur();
  }

  /** "3 / 40" only near the end. */
  protected left(): string {
    const max = this.max();
    const n = this.control().value?.length ?? 0;
    return max && n >= max * 0.8 ? `${n} / ${max}` : '';
  }
}
