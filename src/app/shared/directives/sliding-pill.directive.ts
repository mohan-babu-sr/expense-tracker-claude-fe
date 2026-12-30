import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import { prefersReducedMotion } from '../utils/motion';

const CHOSEN = '[aria-selected="true"], .mat-button-toggle-checked';

/**
 * The white pill under the chosen tab (v24.1, R120 AC16, design §79.6): one element that moves, on every app-tab-bar and every
 * mat-button-toggle-group. It watches the DOM, so the pages need no code. Look: `.sliding-pill` in styles.scss.
 */
@Directive({ selector: 'mat-button-toggle-group,[appSlidingPill]', standalone: false })
export class SlidingPillDirective {
  constructor() {
    const track = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const pill = document.createElement('span');
      pill.className = 'sliding-pill';
      pill.setAttribute('aria-hidden', 'true');
      track.prepend(pill);

      let last: { on: Element; x: number; width: number } | undefined;
      const place = () => {
        const on = track.querySelector<HTMLElement>(CHOSEN);
        pill.hidden = !on?.offsetWidth;
        if (!on || pill.hidden) return (last = undefined);
        const [x, width] = [on.offsetLeft, on.offsetWidth];
        if (last && last.on === on && last.x === x && last.width === width) return last;
        // Placed at once, then moved from where it was: only `transform` is animated.
        pill.style.left = `${x}px`;
        pill.style.width = `${width}px`;
        if (last && last.on !== on && !prefersReducedMotion()) {
          pill.animate([{ transform: `translateX(${last.x - x}px) scaleX(${last.width / width})` }, { transform: 'none' }], {
            duration: 240,
            easing: 'cubic-bezier(0.2, 0, 0, 1)',
          });
        }
        return (last = { on, x, width });
      };
      const sizes = new ResizeObserver(place);
      const watch = () => {
        sizes.disconnect();
        sizes.observe(track);
        for (const el of track.children) if (el !== pill) sizes.observe(el);
      };
      const changes = new MutationObserver((list) => {
        if (list.some((m) => m.type === 'childList' && m.target === track)) watch();
        place();
      });
      changes.observe(track, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected'] });
      watch();
      place();
      destroy.onDestroy(() => {
        sizes.disconnect();
        changes.disconnect();
      });
    });
  }
}
