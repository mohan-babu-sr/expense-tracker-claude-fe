import { Component, ElementRef, effect, input, output, signal, untracked, viewChild } from '@angular/core';

/**
 * Common frame of the guest pages (R13; v16.1 R66; v26.1 R125, design §82.4):
 * - green side: the logo, the ring (`fill`, `icon`), on a laptop `sideTitle` and `sideText`; with `card` the page's own `<… authSide>` stands
 *   there too, on a phone in the ring's place;
 * - sheet: on a page with steps Back, "Step n of 3" and the bars with their words; title, subtitle, the page's content and an optional footer
 *   (`<div authFooter>`); `<div authEyebrow>` above the title (Admin's "Site admin only").
 * Auth-only, so it lives in the auth feature rather than SharedModule.
 */
@Component({
  selector: 'app-auth-card',
  standalone: false,
  templateUrl: './auth-card.html',
  styleUrl: './auth-card.scss',
  host: { class: 'auth-page' }, // styles.scss gives the fields their card fill (needs Material's inner parts)
})
export class AuthCard {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** Words of the steps (e.g. You · PIN · Group). With `step` ≥ 1 the header shows Back + the step bars. */
  readonly steps = input<readonly string[]>([]);
  /** 1-based current step; 0 = not on a numbered step; one more than there are words = "Last step" (the email code). */
  readonly step = input(0);
  /** The header's Back button (step pages only). */
  readonly stepBack = output<void>();

  /** The ring's white part, 0–1, and what stands in it. */
  readonly fill = input(0);
  readonly icon = input('lock');
  /** Done: the ring closes with a tick (AC13). */
  readonly closing = input(false);
  /** The device asks for Face ID / fingerprint. */
  readonly asking = input(false);
  readonly card = input(false);
  readonly sideTitle = input('');
  readonly sideText = input('');

  protected readonly goesBack = signal(false);
  /** The first title doesn't slide: the page itself has just come. */
  protected readonly first = signal(true);
  private readonly titleEl = viewChild.required<ElementRef<HTMLElement>>('titleEl');

  constructor() {
    // A new numbered step → focus its title, so a screen reader announces it and the keyboard starts there. Not
    // a field: on the iPhone that would pop the keyboard up over the step's words. Not when coming from / going to a
    // non-numbered step or the code (the page decides there, e.g. "Change email" focuses the email field).
    let previous: number | undefined;
    let title: string | undefined;
    effect(() => {
      const step = this.step();
      const words = this.title();
      const numbered = (n: number) => n >= 1 && n <= this.steps().length;
      if (title !== undefined && title !== words) this.first.set(false);
      if (previous !== undefined && step !== previous) {
        this.goesBack.set(step < previous);
        const last = previous > this.steps().length; // from the code: back to the step before, or on to the end page
        if ((numbered(step) && (numbered(previous) || step === previous - 1)) || (last && !step)) {
          untracked(() => queueMicrotask(() => this.titleEl().nativeElement.focus()));
        }
      }
      previous = step;
      title = words;
    });
  }
}
