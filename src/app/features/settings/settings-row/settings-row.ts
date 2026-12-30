import { Component, booleanAttribute, input, output } from '@angular/core';
import { Params } from '@angular/router';

let nextId = 0;

/**
 * One row of Settings (v24.1, R120 AC10, design §79.3): icon tile, title with a small line, value, then an arrow or a switch. Put it on the
 * `<li>` of a `.group-list`. It is a link (`link` / `href`), a switch (`switchOn` set), plain text (`static`) or a button.
 * An avatar instead of the icon: project it. The mark after the title (a pill) too: `slot="end"`.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- on the li itself: a list may hold only li
  selector: 'li[app-settings-row]',
  standalone: false,
  templateUrl: './settings-row.html',
  styleUrl: './settings-row.scss',
})
export class SettingsRow {
  readonly label = input.required<string>();
  readonly icon = input('');
  readonly hint = input<string | null>('');
  readonly value = input<string | null>('');
  readonly link = input('');
  readonly query = input<Params | null>(null);
  readonly href = input('');
  readonly switchOn = input<boolean>();
  readonly disabled = input(false);
  /** For the tests: on the switch or the row. */
  readonly testId = input<string | null>(null);
  /** Red: leaves, deletes, signs out. No arrow. */
  readonly danger = input(false, { transform: booleanAttribute });
  readonly static = input(false, { transform: booleanAttribute });
  readonly go = input('chevron_right');

  /** A button or a link of the app was pressed. */
  readonly press = output<void>();
  readonly switched = output<boolean>();
  protected readonly id = `settings-row-${nextId++}`;

  /** The switch shows what is really set: whoever listens may refuse or be too late. */
  protected change(event: { checked: boolean; source: { checked: boolean } }): void {
    this.switched.emit(event.checked);
    queueMicrotask(() => (event.source.checked = !!this.switchOn()));
  }
}
