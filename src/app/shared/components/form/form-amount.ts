import { Component, ElementRef, booleanAttribute, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormControl } from '@angular/forms';
import { LayoutService } from '../../../core/services/layout.service';
import { applyKey, evaluateAmount, normaliseExpression } from '../../utils/amount-expression';
import { groupDigits, rupees, typedAmount } from '../../utils/amount-text';
import { PadKey } from '../amount-pad/amount-pad';
import { FormShell, PadTarget } from './form-shell';

/**
 * The big amount of a form (R115, R119 AC1, design §78.4): a sum may be typed, commas come by themselves, long amounts get smaller.
 * The control holds plain text without commas ("1200.50", "120+45"); read it with `amountOf`. On the phone a tap brings up the
 * app's own number pad, which the form's shell draws.
 */
@Component({
  selector: 'app-form-amount',
  standalone: false,
  templateUrl: './form-amount.html',
  styleUrl: './form-amount.scss',
  host: { '[class.form-amount--band]': 'band()', '[class.form-amount--line]': 'line()', '[class.form-amount--phone]': 'phone()' },
})
export class FormAmount implements PadTarget {
  readonly control = input.required<FormControl<string | null>>();
  readonly label = input('Amount');
  readonly fieldId = input('form-amount');
  readonly hint = input('');
  readonly error = input('');
  /** Short forms: centred in a soft block. */
  readonly band = input(false, { transform: booleanAttribute });
  /** One line: the word at the left, the amount at the right (Add several on a tablet). */
  readonly line = input(false, { transform: booleanAttribute });
  readonly readOnly = input(false);
  /** The field got the focus. */
  readonly focused = output<void>();
  /** Enter with a normal keyboard. */
  readonly entered = output<void>();

  private readonly layout = inject(LayoutService);
  protected readonly phone = this.layout.isPhone;
  protected readonly hasHover = this.layout.hasHover;
  private readonly shell = inject(FormShell, { optional: true });
  /** Add expense draws the pad itself. */
  readonly padUp = input(false);
  protected readonly padOpen = computed(() => (this.shell ? this.shell.padOpen() && this.shell.pad() === this : this.padUp()));
  protected readonly locked = computed(() => this.readOnly() || !!this.shell?.locked());
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  private readonly text = signal('');
  private readonly focus = signal(false);
  protected readonly typing = computed(() => this.padOpen() || this.focus());
  private readonly result = computed(() => evaluateAmount(this.text()));
  protected readonly sum = computed(() => {
    const r = this.result();
    return r.kind === 'ok' && r.hasOperator ? `= ${rupees(r.value)}` : '';
  });
  protected readonly shown = computed(() => {
    const r = this.result();
    if (this.typing() || r.kind !== 'ok') return groupDigits(this.text());
    return rupees(r.value).slice(1);
  });
  protected readonly size = computed(() => {
    const digits = this.shown().replace(/[.,]/g, '').length;
    return digits <= (this.band() || this.phone() ? 6 : 5) ? 'l' : digits <= 8 ? 'm' : 's';
  });
  protected readonly wrong = computed(() => {
    const r = this.result();
    // Why it can't be read ("too large") says more than the form's own words.
    return r.kind === 'invalid' ? r.message : this.error();
  });

  constructor() {
    effect((onCleanup) => {
      const control = this.control();
      const read = () => this.text.set(normaliseExpression(String(control.value ?? '')));
      read();
      const sub = control.valueChanges.subscribe(read);
      onCleanup(() => sub.unsubscribe());
    });
    this.shell?.pad.set(this);
  }

  protected gotFocus(): void {
    this.focus.set(true);
    this.focused.emit();
    if (!this.shell || this.locked()) return;
    this.shell.open.set(null);
    this.shell.pad.set(this);
    if (this.phone()) this.shell.padOpen.set(true);
  }

  protected lostFocus(): void {
    this.focus.set(false);
  }

  protected typed(event: Event): void {
    const field = this.field().nativeElement;
    const next = typedAmount(this.text(), field.value, field.selectionStart ?? field.value.length, (event as InputEvent).inputType);
    this.write(next.text);
    field.value = next.shown;
    field.setSelectionRange(next.caret, next.caret);
  }

  press(key: PadKey): void {
    const now = this.text();
    this.write(key === 'clear' ? '' : key === 'back' ? now.slice(0, -1) : applyKey(now, key));
  }

  /** A button beside it: type another amount. */
  type(): void {
    this.field().nativeElement.focus();
  }

  leave(): void {
    this.field().nativeElement.blur();
  }

  private write(text: string): void {
    const control = this.control();
    control.setValue(text);
    control.markAsDirty();
  }

  protected enter(event: Event): void {
    event.preventDefault();
    if (this.phone() && this.shell) this.shell.closePad();
    else {
      this.entered.emit();
      if (this.shell) this.field().nativeElement.form?.requestSubmit();
    }
  }
}
