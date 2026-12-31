import { Component, DestroyRef, ElementRef, inject, input, signal } from '@angular/core';
import { between, onScroll } from '../../../shared/public/on-scroll';
import { PLACES } from './landing-story.places';

const MOMENTS = [
  { picture: 'add', top: 9, title: 'Spent something? Add it in seconds', text: 'Amount, category, shop, done. Everyone at home sees it at once.' },
  { picture: 'home', top: 20, title: "Everyone sees what's left", text: 'One number for the whole home, and how much is safe to spend today.' },
  { picture: 'budgets', top: 68, title: 'You know before it runs out', text: 'Budgets turn amber at 80%, so there is still time to slow down.' },
  {
    picture: 'upcoming',
    top: 40,
    title: 'No bill comes as a surprise',
    text: 'Rent, fees and insurance wait in one list. You get a reminder, then tick them off.',
  },
] as const;

/** Moving needs room for the phone and the words together; otherwise the four stand one below the other. */
const STILL = '(prefers-reduced-motion: reduce), (max-height: 559.98px)';

/**
 * v26.1 (R125 AC8, design §82.3): the phone stays, four real screens change in it while the page scrolls. Which one follows from how far this
 * part has passed; nothing holds the scrolling itself. The words of all four are always in the page (screen readers, search in the page).
 */
@Component({
  selector: 'app-landing-story',
  standalone: false,
  templateUrl: './landing-story.html',
  styleUrl: './landing-story.scss',
  host: { '[class.is-still]': 'still()' },
})
export class LandingStory {
  readonly scheme = input.required<'light' | 'dark'>();
  protected readonly moments = MOMENTS.map((m) => {
    const [x, y, w, h] = PLACES[m.picture];
    return { ...m, x, y, w, h };
  });
  protected readonly now = signal(0);
  /** The pictures are loaded with the first scrolling, not with the page. */
  protected readonly near = signal(false);
  protected readonly still = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const query = matchMedia(STILL);
    const change = () => this.still.set(query.matches);
    change();
    query.addEventListener('change', change);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', change));
    onScroll((scroller) => {
      const { top, height } = this.host.getBoundingClientRect();
      const screen = scroller.clientHeight;
      if (scroller.scrollTop > 0 || top < screen) this.near.set(true);
      if (this.still()) return;
      const passed = between(-top / Math.max(1, height - screen)) * MOMENTS.length;
      this.now.set(Math.min(MOMENTS.length - 1, Math.floor(passed)));
      this.host.querySelectorAll<HTMLElement>('.dots b').forEach((dot, i) => dot.style.setProperty('--f', String(between(passed - i))));
    });
  }

  protected file(picture: string): string {
    return `landing/${picture}-${this.scheme()}.webp`;
  }
}
