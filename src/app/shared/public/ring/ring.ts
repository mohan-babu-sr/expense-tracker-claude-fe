import { Component, computed, input } from '@angular/core';

/** The part of the ring that `fill` paints is a little longer than its path, so no dot of the round end is left at 0. */
const PATH = 1.02;

/**
 * v26.1 (R125, design §82.1): the logo's ring, big. Two looks:
 * - with `fill` (0–1): a dial. The white part grows with it, `icon` stands in the middle (sign in, create account).
 * - without: green and gold, it draws itself when the page opens (landing page, Welcome, legal pages).
 * Decoration only. One ring per page is `main`: it moves to the next page's (PageMotion, styles.scss).
 */
@Component({
  selector: 'app-ring',
  standalone: false,
  templateUrl: './ring.html',
  styleUrl: './ring.scss',
  host: { 'aria-hidden': 'true', class: 'ring-mark', '[class.ring-mark--main]': 'main()', '[class.is-dial]': 'fill() !== null' },
})
export class Ring {
  readonly fill = input<number | null>(null);
  readonly icon = input('');
  readonly main = input(true);
  protected readonly length = PATH;
  protected readonly offset = computed(() => PATH * (1 - Math.min(1, Math.max(0, this.fill() ?? 0))));
}
