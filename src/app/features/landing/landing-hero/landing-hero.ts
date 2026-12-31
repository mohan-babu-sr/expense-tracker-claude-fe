import { Component, ElementRef, inject, input, output } from '@angular/core';
import { prefersReducedMotion } from '../../../shared/utils/motion';

/**
 * v26.1 (R125 AC7, design §82.3): the top of the landing page: rising title, the ring, a phone at an angle and two small cards. The page
 * sets `--h` (0 → 1) on `.stage` while it scrolls away.
 */
@Component({
  selector: 'app-landing-hero',
  standalone: false,
  templateUrl: './landing-hero.html',
  styleUrl: './landing-hero.scss',
})
export class LandingHero {
  readonly scheme = input.required<'light' | 'dark'>();
  /** "See a month" was pressed. */
  readonly month = output<void>();
  protected readonly title = ['Know', "what's", 'left,', 'together.'];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canLean = matchMedia('(hover: hover)').matches && !prefersReducedMotion();

  /** With a mouse the phone turns a little towards the pointer. */
  protected lean(event: PointerEvent): void {
    if (!this.canLean) return;
    const stage = this.host.querySelector<HTMLElement>('.stage')!.style;
    stage.setProperty('--tx', ((event.clientX / innerWidth - 0.5) * 12).toFixed(1));
    stage.setProperty('--ty', ((0.5 - event.clientY / innerHeight) * 9).toFixed(1));
  }
}
