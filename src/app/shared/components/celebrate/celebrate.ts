import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { prefersReducedMotion } from '../../utils/motion';

const PIECES = 28;
const VISIBLE_MS = 1800;

/**
 * A short confetti burst over the page (R38 AC3, design §19.7): CSS only, ~1.2 s per piece, `aria-hidden`
 * (the words beside it — "Goal reached 🎉", "All paid" — say it for screen readers). Removed from the DOM when
 * done. Reduce motion → nothing. Decide WHEN with `celebrateOnce(key)`; this only draws.
 *
 *   <app-celebrate [show]="celebrate()" />
 */
@Component({
  selector: 'app-celebrate',
  standalone: false,
  templateUrl: './celebrate.html',
  styleUrl: './celebrate.scss',
})
export class Celebrate {
  readonly show = input(false);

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
        if (prefersReducedMotion()) return;
        clearTimeout(timer);
        this.active.set(true);
        timer = setTimeout(() => this.active.set(false), VISIBLE_MS);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
