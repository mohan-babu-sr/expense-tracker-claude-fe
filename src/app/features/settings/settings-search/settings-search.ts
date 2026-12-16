import { Component, model } from '@angular/core';

/**
 * v16.9 (R74 AC5, design §34.4): the Settings search box — a 48 px pill above the hub (phone / tablet) and right of
 * the title (laptop). The page owns the text; `SettingsResults` shows what matches. Esc or ✕ clears.
 */
@Component({
  selector: 'app-settings-search',
  standalone: false,
  templateUrl: './settings-search.html',
  styleUrl: './settings-search.scss',
})
export class SettingsSearch {
  readonly query = model('');

  protected clear(input: HTMLInputElement): void {
    this.query.set('');
    input.focus();
  }
}
