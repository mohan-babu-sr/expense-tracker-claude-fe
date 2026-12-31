import { DestroyRef, ElementRef, NgZone, afterNextRender, inject } from '@angular/core';

/**
 * v26.1 (R125, design §82.1): calls `look` at most once per drawn frame, while the page scrolls and when its size changes. The app scrolls
 * inside `mat-sidenav-content`, not in the window. Passive, so it never slows the finger down (AC3), and outside Angular, so a frame redraws
 * a page only when a signal really changed. Call it in the constructor.
 */
export function onScroll(look: (scroller: HTMLElement) => void): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const zone = inject(NgZone);
  let stop: (() => void) | undefined;
  afterNextRender(() =>
    zone.runOutsideAngular(() => {
      const scroller = host.closest<HTMLElement>('mat-sidenav-content');
      if (!scroller) return;
      let frame = 0;
      const ask = () => {
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          look(scroller);
        });
      };
      const size = new ResizeObserver(ask);
      size.observe(host);
      size.observe(scroller);
      scroller.addEventListener('scroll', ask, { passive: true });
      stop = () => {
        cancelAnimationFrame(frame);
        size.disconnect();
        scroller.removeEventListener('scroll', ask);
      };
    }),
  );
  inject(DestroyRef).onDestroy(() => stop?.());
}

export const between = (n: number, min = 0, max = 1): number => Math.min(max, Math.max(min, n));
