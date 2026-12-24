import { Injectable, signal } from '@angular/core';
import { currentMonth } from '../../shared/utils/date.utils';

/** What Home's parts share (v18.7, R94 AC4, design §54.1). Provided by the page, so each visit starts at this month. */
@Injectable()
export class HomeMonth {
  readonly month = signal(currentMonth());
  /** Bumped by pull to refresh, Add, salary and edits: every loader re-runs (design §25.6). */
  readonly reloads = signal(0);

  reload(): void {
    this.reloads.update((n) => n + 1);
  }
}
