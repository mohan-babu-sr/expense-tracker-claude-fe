import { Component, computed, input, output } from '@angular/core';
import { SearchContext, searchSettings } from '../settings-sections';

/**
 * v16.9 (R74 AC5, design §34.4): what the Settings search found — rows "Change PIN · Profile & sign-in" that open
 * the section (and its popup, `?open=`), or "No settings match “x”". Replaces the hub's groups (phone / tablet) or
 * the pane (laptop) while there is a query.
 */
@Component({
  selector: 'app-settings-results',
  standalone: false,
  templateUrl: './settings-results.html',
  styleUrls: ['../settings-list.scss', './settings-results.scss'],
})
export class SettingsResults {
  readonly query = input.required<string>();
  readonly ctx = input.required<SearchContext>();
  /** A result was chosen → the page clears the search. */
  readonly picked = output<void>();

  protected readonly results = computed(() => searchSettings(this.query(), this.ctx()));
}
