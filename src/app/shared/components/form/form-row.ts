import { Component, ElementRef, Injector, TemplateRef, afterNextRender, booleanAttribute, computed, contentChild, inject, input, output, viewChild } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { FormShell } from './form-shell';

/**
 * One line of a form's list (v23.0, R115; v24.0 for every form, R119, design §78.2): icon, name, value and an arrow.
 * Inside a form shell it opens by itself: write the choices as `<ng-template>` in it, and call `close()` when one is chosen.
 *
 *   <app-form-row #repeat label="Repeats" icon="event_repeat" [value]="…">
 *     <ng-template><app-choice-tiles … (picked)="set($event); repeat.close()" /></ng-template>
 *   </app-form-row>
 *
 * Add expense has no shell: there `open` / `popup` come from outside, and a tap only tells (`toggled`).
 */
@Component({
  selector: 'app-form-row',
  standalone: false,
  templateUrl: './form-row.html',
  styleUrl: './form-row.scss',
  host: { '[class.form-row--open]': 'isOpen()' },
})
export class FormRow {
  readonly label = input.required<string>();
  readonly value = input('');
  /** The end of the value, never cut off: a card's last digits. */
  readonly tail = input('');
  /** The icon's own colour (a category). */
  readonly icon = input('category');
  readonly color = input<string | null>(null);
  /** A member's avatar instead of the icon. */
  readonly userId = input<string | null>(null);
  readonly userName = input('');
  /** Small second line under the value, with its icon. */
  readonly hint = input('');
  readonly hintIcon = input('');
  readonly error = input('');
  /** Shown while there is no value: "Any", "Optional". */
  readonly empty = input('Choose');
  /** One line above the choices: "The first month it is due." */
  readonly why = input('');
  readonly open = input(false);
  /** Opens a sheet instead of unfolding. */
  readonly popup = input(false, { transform: booleanAttribute });
  /** Somebody else's expense: only to read. */
  readonly locked = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  readonly toggled = output<void>();

  private readonly shell = inject(FormShell, { optional: true });
  private readonly sheets = inject(MatBottomSheet);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly content = contentChild<TemplateRef<unknown>>(TemplateRef);
  /** Only with a shell: an `@if` written inside a row (Add expense) counts as a template too. */
  protected readonly choices = computed(() => (this.shell ? this.content() : null));
  private readonly sheetTpl = viewChild.required<TemplateRef<unknown>>('sheetTpl');
  private sheet?: MatBottomSheetRef<unknown>;
  private stopWaiting?: () => void;

  readonly isOpen = computed(() => (this.shell ? this.shell.open() === this : this.open()));
  protected readonly inSheet = computed(() => this.shell?.choicesInSheet() ?? this.popup());
  protected readonly off = computed(() => this.disabled() || !!this.shell?.locked());

  protected tap(): void {
    if (!this.shell) return this.toggled.emit();
    this.shell.padOpen.set(false);
    if (this.inSheet()) {
      this.sheet = this.sheets.open(this.sheetTpl(), { ariaLabel: this.label(), autoFocus: '[role=option][tabindex="0"], [aria-pressed=true], button' });
      this.sheet.afterDismissed().subscribe(() => (this.sheet = undefined));
    } else if (this.isOpen()) this.close();
    else {
      this.shell.open.set(this);
      this.later(() => this.enter());
    }
  }

  /** Chosen, or Esc: the choices go and the row has the focus again. */
  close(): void {
    if (this.sheet) return this.sheet.dismiss();
    if (!this.isOpen()) return;
    this.stopWaiting?.();
    this.shell?.open.set(null);
    this.later(() => this.host.nativeElement.querySelector('button')?.focus({ preventScroll: true }));
  }

  /** The focus goes into the choices. Categories may still be on their way: then as soon as they are there, if nobody moved on. */
  private enter(): void {
    const row = this.host.nativeElement;
    const panel = row.querySelector<HTMLElement>('.row__panel');
    if (!panel) return;
    const go = () => {
      const first = panel.querySelector<HTMLElement>(':is([role=option][tabindex="0"], [aria-pressed=true], .mat-calendar-body-active, button)');
      first?.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'nearest' });
      return !!first;
    };
    if (go()) return;
    const waiting = new MutationObserver(() => {
      if (!panel.isConnected || !row.contains(document.activeElement) || go()) waiting.disconnect();
    });
    waiting.observe(panel, { childList: true, subtree: true });
    this.stopWaiting = () => waiting.disconnect();
  }

  private later(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }
}
