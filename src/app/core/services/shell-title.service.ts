import { Injectable, computed, signal } from '@angular/core';

/**
 * v14.0 (R46 AC2, design §25.2): "large title" on the phone. A page's <app-page-header> shows its title large under
 * the toolbar; while that large title is on screen the toolbar leaves its own (small) title out, and once it has
 * scrolled under the toolbar the toolbar shows it — like iOS large titles.
 *
 * Counts the large titles on screen (a page could have more than one header; leaving a page removes its count).
 */
@Injectable({ providedIn: 'root' })
export class ShellTitleService {
  private readonly visible = signal(0);

  /** True while a page's large title is visible — the toolbar hides its small title then. */
  readonly largeTitleVisible = computed(() => this.visible() > 0);

  /** A large title came into view (+1) or left it (−1). */
  change(delta: 1 | -1): void {
    this.visible.update((n) => Math.max(0, n + delta));
  }
}
