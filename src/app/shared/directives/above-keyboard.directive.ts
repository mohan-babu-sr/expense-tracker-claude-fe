import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * A bottom sheet with a text field (v23.0, design §74.8): iOS does not shrink the page for its keyboard, so the sheet's
 * lower part would stay behind it. This adds the keyboard's height below the content. 0 where the browser does it itself.
 */
@Directive({ selector: '[appAboveKeyboard]', standalone: false, host: { class: 'above-keyboard' } })
export class AboveKeyboardDirective {
  constructor() {
    const el: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const view = window.visualViewport;
    if (!view) return;
    const place = () => {
      const hidden = window.innerHeight - view.height * view.scale;
      el.style.setProperty('--keyboard', `${hidden > 80 ? Math.round(hidden) : 0}px`);
    };
    view.addEventListener('resize', place);
    inject(DestroyRef).onDestroy(() => view.removeEventListener('resize', place));
  }
}
