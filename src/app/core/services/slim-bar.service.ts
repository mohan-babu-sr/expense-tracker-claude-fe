import { Injectable, Signal, signal } from '@angular/core';

export interface SlimPage {
  title: Signal<string>;
  detail: Signal<string>;
  /** The title is above the top edge. */
  gone: Signal<boolean>;
  /** The page's own Back stands in the bar too (a trip, a page of Settings on the phone). */
  back: Signal<(() => void) | null>;
  /** Where the focus goes after "to the top". */
  heading: HTMLElement;
}

/** What the slim bar shows (v24.1, R120 AC15, design §79.6): the page's title gives it (`appSlimTitle`), the shell draws it. */
@Injectable({ providedIn: 'root' })
export class SlimBarService {
  readonly page = signal<SlimPage | null>(null);
  /** The month chosen inside a page whose title doesn't know it (Plan › Month). */
  readonly month = signal('');
}
