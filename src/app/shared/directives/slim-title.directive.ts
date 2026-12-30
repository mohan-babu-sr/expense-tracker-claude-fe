import { DestroyRef, Directive, ElementRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { SlimBarService, SlimPage } from '../../core/services/slim-bar.service';

/** On a page's title (v24.1, R120 AC15): once it is scrolled out of sight, the shell's slim bar shows it. '' = no bar on this page. */
@Directive({ selector: '[appSlimTitle]', standalone: false })
export class SlimTitleDirective {
  readonly appSlimTitle = input.required<string>();
  readonly slimDetail = input<string | undefined>('');
  readonly slimBack = input<(() => void) | null>(null);

  constructor() {
    const heading = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const bar = inject(SlimBarService);
    const gone = signal(false);
    const page: SlimPage = { title: this.appSlimTitle, detail: computed(() => this.slimDetail() ?? ''), gone, back: this.slimBack, heading };
    let observer: IntersectionObserver | undefined;
    afterNextRender(() => {
      if (!this.appSlimTitle()) return;
      bar.page.set(page);
      observer = new IntersectionObserver(([e]) => gone.set(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 1), {
        root: heading.closest('mat-sidenav-content'),
      });
      observer.observe(heading);
    });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      bar.page.update((p) => (p === page ? null : p)); // the next page may be there already
    });
  }
}
