import { DestroyRef, Directive, ElementRef, afterNextRender, inject, output } from '@angular/core';
import { prefersReducedMotion } from '../utils/motion';

/**
 * v26.1 (R125, design §82.1): the element comes in when it is scrolled into view, once. The hidden look (`reveal`, in _public.scss) is
 * added here and not in the template: with Reduce motion, in a browser without IntersectionObserver or after an error it is simply there.
 */
@Directive({ selector: '[appReveal]', standalone: false })
export class RevealDirective {
  /** In view now (or at once without motion): the moment to let a number run. */
  readonly seen = output<void>({ alias: 'appRevealSeen' });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let watcher: IntersectionObserver | undefined;
    afterNextRender(() => {
      if (prefersReducedMotion() || typeof IntersectionObserver !== 'function') return this.seen.emit();
      watcher = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          watcher?.disconnect();
          el.classList.add('is-in');
          this.seen.emit();
        },
        // Everything above the screen counts as seen: a link can jump over parts, and they must not be empty on the way back.
        { threshold: 0.12, root: el.closest('mat-sidenav-content'), rootMargin: '100000px 0px 0px' },
      );
      el.classList.add('reveal');
      watcher.observe(el);
    });
    inject(DestroyRef).onDestroy(() => watcher?.disconnect());
  }
}
