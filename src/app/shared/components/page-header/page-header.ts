import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { LayoutService } from '../../../core/services/layout.service';
import { ShellTitleService } from '../../../core/services/shell-title.service';
import { TOOLBAR_HEIGHT_PX } from '../../utils/layout-constants';

/**
 * Page title + optional subtitle + projected actions (NFR6). Used at the top of every page:
 *
 *   <app-page-header title="Expenses" subtitle="November 2026">
 *     <button mat-flat-button>Add expense</button>
 *   </app-page-header>
 *
 * v14.0 (R46 AC2): on the phone the title shows large under the toolbar; an IntersectionObserver tells the shell
 * (ShellTitleService) whether it is still in view, so the toolbar shows the small title only once this one has
 * scrolled under it.
 */
@Component({
  selector: 'app-page-header',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-header.html',
  styleUrl: './page-header.scss',
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly layout = inject(LayoutService);
  private readonly shellTitle = inject(ShellTitleService);
  /** What this header last reported — so it never counts twice or forgets to take itself back. */
  private inView = false;

  constructor() {
    let observer: IntersectionObserver | undefined;
    afterNextRender(() => {
      if (typeof IntersectionObserver !== 'function') return;
      // The toolbar covers the top 56px: a title under it counts as scrolled away.
      observer = new IntersectionObserver(([entry]) => this.report(entry.isIntersecting), {
        rootMargin: `-${TOOLBAR_HEIGHT_PX}px 0px 0px 0px`,
      });
      observer.observe(this.heading().nativeElement);
    });
    // Only the phone has the toolbar; elsewhere the page title is simply the heading.
    effect(() => {
      if (this.layout.navMode() !== 'bar') this.report(false);
      else if (observer) {
        observer.unobserve(this.heading().nativeElement);
        observer.observe(this.heading().nativeElement); // re-report the current state
      }
    });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      this.report(false);
    });
  }

  private report(visible: boolean): void {
    const show = visible && this.layout.navMode() === 'bar';
    if (show === this.inView) return;
    this.inView = show;
    this.shellTitle.change(show ? 1 : -1);
  }
}
