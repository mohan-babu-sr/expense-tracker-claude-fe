import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input } from '@angular/core';
import { recallShape, rememberShape } from '../../utils/page-shape';

export type SkeletonVariant = 'dashboard' | 'hero-list' | 'budgets' | 'upcoming' | 'columns' | 'list' | 'cards' | 'line';

/** When to look at the loaded page: after its entrance, and again when late parts (charts) are in. */
const LOOK_AFTER_MS = [900, 3000];

/** The latest placeholder of each parent: an earlier one's look would measure the wrong page (e.g. Open → Done). */
const latest = new WeakMap<Element, symbol>();

/**
 * Loading placeholder (R36 AC1; v18.1 R88, design §48): grey shapes where the page's boxes and lines will be, so nothing
 * jumps when the data comes. Shimmers unless the device asks for reduced motion. Hidden from screen readers — the global
 * progress bar already says "Loading".
 *
 * `page`: draws that page's last shape on this device, and remembers the new one once the page has loaded (it looks at
 * the elements that take its place in the parent). `variant`: the usual shape, for the first visit.
 *
 *   <app-skeleton page="budgets" variant="budgets" />
 */
@Component({
  selector: 'app-skeleton',
  standalone: false,
  templateUrl: './skeleton.html',
  styleUrl: './skeleton.scss',
  host: { 'aria-hidden': 'true', class: 'skeleton' },
})
export class Skeleton {
  readonly variant = input<SkeletonVariant>('list');
  readonly count = input(6);
  readonly page = input<string>();

  protected readonly items = computed(() => Array.from({ length: this.count() }, (_, i) => i));
  protected readonly shape = computed(() => (this.page() ? recallShape(this.page()!) : null));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let parent: Element | null = null;
    let stays = new Set<Element>();
    let offset = 0;
    const me = Symbol();
    afterNextRender(() => {
      parent = host.parentElement;
      if (!parent) return;
      latest.set(parent, me);
      stays = new Set(parent.children);
      offset = host.getBoundingClientRect().top - parent.getBoundingClientRect().top;
    });
    inject(DestroyRef).onDestroy(() => {
      const page = this.page();
      const box = parent;
      if (!page || !box) return;
      for (const ms of LOOK_AFTER_MS) {
        setTimeout(() => {
          // Left the page, another placeholder came since, or it is loading again → nothing to look at.
          if (!box.isConnected || latest.get(box) !== me || box.querySelector('app-skeleton')) return;
          const came = [...box.children].filter((el) => !stays.has(el));
          const r = box.getBoundingClientRect();
          const left = r.left + (parseFloat(getComputedStyle(box).paddingLeft) || 0);
          rememberShape(page, came, left, r.top + offset);
        }, ms);
      }
    });
  }
}
