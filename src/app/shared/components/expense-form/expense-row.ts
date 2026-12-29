import { Component, booleanAttribute, input, output } from '@angular/core';

/**
 * One line of the expense form's list (v23.0, R115, design §74.2): icon, name, value and an arrow. A tap asks to open
 * its choices: a sheet on the phone (`popup`), else in the row itself (`open`), where the projected content shows.
 */
@Component({
  selector: 'app-expense-row',
  standalone: false,
  templateUrl: './expense-row.html',
  styleUrl: './expense-row.scss',
  host: { '[class.expense-row--open]': 'open()' },
})
export class ExpenseRow {
  readonly label = input.required<string>();
  readonly value = input('');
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
  readonly open = input(false);
  /** Opens a sheet instead of unfolding. */
  readonly popup = input(false);
  /** Somebody else's expense: only to read. */
  readonly locked = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  readonly toggled = output<void>();
}
