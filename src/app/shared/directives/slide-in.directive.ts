import { Directive, ElementRef, effect, inject, input } from '@angular/core';
import { prefersReducedMotion } from '../utils/motion';

/** Around the content of tabs (v24.1, R120 AC16): another tab's content comes in from the side of that tab. The input = the tab's place. */
@Directive({ selector: '[appSlideIn]', standalone: false })
export class SlideInDirective {
  readonly appSlideIn = input.required<number>();

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let before: number | undefined;
    effect(() => {
      const now = this.appSlideIn();
      if (before !== undefined && before !== now && !prefersReducedMotion()) {
        el.animate([{ transform: `translateX(${now > before ? 24 : -24}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
          duration: 200,
          easing: 'cubic-bezier(0.2, 0, 0, 1)',
        });
      }
      before = now;
    });
  }
}
