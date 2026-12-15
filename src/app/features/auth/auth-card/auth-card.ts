import { Component, ElementRef, effect, input, output, untracked, viewChild } from '@angular/core';

/**
 * Common frame of the guest pages (R13; v16.1 R66, design §31.8):
 * - header: the logo + name, or — on a page with steps — Back, "Step n of 3" and the step bars with their words;
 * - the title (left) and an optional subtitle;
 * - the page's content, and an optional footer (`<div authFooter>`, e.g. "New here? Create account");
 * - optional content above the title: `<div authHero>` (Welcome's preview card) and `<div authEyebrow>` (Admin's
 *   "Site admin only").
 * Phone: no card — the page is the surface. From 600px: one solid card. A soft accent glow at the top of the page.
 * Auth-only, so it lives in the auth feature rather than SharedModule.
 */
@Component({
  selector: 'app-auth-card',
  standalone: false,
  templateUrl: './auth-card.html',
  styleUrl: './auth-card.scss',
  host: { class: 'auth-page' }, // styles.scss gives the phone fields their card fill (needs Material's inner parts)
})
export class AuthCard {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** Words of the steps (e.g. You · PIN · Group). With `step` ≥ 1 the header shows Back + the step bars. */
  readonly steps = input<readonly string[]>([]);
  /** 1-based current step; 0 = not on a numbered step (the logo row shows). */
  readonly step = input(0);
  /** The header's Back button (step pages only). */
  readonly stepBack = output<void>();

  private readonly titleEl = viewChild.required<ElementRef<HTMLElement>>('titleEl');

  constructor() {
    // A new numbered step → focus its title, so a screen reader announces it and the keyboard starts there. Not
    // a field: on the iPhone that would pop the keyboard up over the step's words. Not when coming from / going to a
    // non-numbered step (the page decides there, e.g. "Change email" focuses the email field).
    let previous = 0;
    effect(() => {
      const step = this.step();
      if (previous >= 1 && step >= 1 && step !== previous) {
        untracked(() => queueMicrotask(() => this.titleEl().nativeElement.focus()));
      }
      previous = step;
    });
  }
}
