import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { prefersReducedMotion } from '../../utils/motion';

const PIECES = 28;
const VISIBLE_MS = 1800;

/**
 * A short confetti burst over the page (R38 AC3, design §19.7): CSS only, ~1.2 s per piece, `aria-hidden`
 * (the words beside it — "Goal reached 🎉", "All paid" — say it for screen readers). Removed from the DOM when
 * done. Reduce motion → nothing. Decide WHEN with `celebrateOnce(key)`; this only draws.
 * v16.3 (R68 AC4, design §31.10): with a `title`, a short message card follows the confetti (at once with Reduce
 * motion) — bottom centre, above the phone bar — until Done.
 *
 *   <app-celebrate [show]="celebrate()" title="Goal reached" text="…" />
 */
@Component({
  selector: 'app-celebrate',
  standalone: false,
  templateUrl: './celebrate.html',
  styleUrl: './celebrate.scss',
})
export class Celebrate {
  readonly show = input(false);
  /** v16.3: the message card's title; none = confetti only. */
  readonly title = input('');
  readonly text = input('');

  /** The message card is up (after the confetti) until Done. */
  protected readonly message = signal(false);

  protected readonly active = signal(false);
  /** Fixed spread per piece (deterministic — no Math.random in the template): left %, drift, spin, delay, colour. */
  protected readonly pieces = Array.from({ length: PIECES }, (_, i) => ({
    left: (i * 37) % 100,
    drift: ((i * 53) % 120) - 60,
    spin: 180 + ((i * 97) % 540),
    delay: (i % 7) * 45,
    colour: i % 5,
    wide: i % 3 === 0,
  }));
  protected readonly visible = computed(() => this.active());

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      if (!this.show()) return;
      untracked(() => {
        clearTimeout(timer);
        if (prefersReducedMotion()) {
          this.message.set(!!this.title());
          return;
        }
        this.active.set(true);
        timer = setTimeout(() => {
          this.active.set(false);
          this.message.set(!!this.title());
        }, VISIBLE_MS);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  protected done(): void {
    this.message.set(false);
  }
}
