import { DOCUMENT } from '@angular/common';
import { AfterViewInit, Component, DestroyRef, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { SettingsService } from '../../../core/services/settings.service';
import { between, onScroll } from '../../../shared/public/on-scroll';
import { prefersReducedMotion } from '../../../shared/utils/motion';

/**
 * The public front page in a browser (v21.0, R113, design §72; approved picture I14). It is drawn before the server has
 * answered "who am I?", so nothing here may need the server.
 *
 * v26.1 (R125, design §82.3): tilted phone (LandingHero), four moments (LandingStory), a header that floats and marks the part being read. What follows
 * the scrolling is set here as CSS variables, once per frame; the movement itself is transform and opacity only.
 */
@Component({
  selector: 'app-landing-page',
  standalone: false,
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.scss',
})
export class LandingPage implements AfterViewInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly settings = inject(SettingsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** What scrolls this page: the shell's. Kept, because at the end the page is already out of it. */
  private scroller: Element | null = null;
  private readonly deviceDark = inject(DOCUMENT).defaultView!.matchMedia('(prefers-color-scheme: dark)');
  private readonly deviceIsDark = signal(this.deviceDark.matches);

  /** Only the pictures of the theme in use are loaded (AC6). */
  protected readonly scheme = computed((): 'light' | 'dark' => {
    const theme = this.settings.settings().theme;
    return (theme === 'system' ? this.deviceIsDark() : theme === 'dark') ? 'dark' : 'light';
  });
  // ---- What follows the scrolling (R125 AC7, AC10, AC11) ----
  protected readonly solid = signal(false);
  protected readonly reading = signal('');
  protected readonly stepsDone = signal(0);


  protected readonly links = [
    { id: 'story', text: 'How it works' },
    { id: 'month', text: 'Your month' },
    { id: 'features', text: 'Features' },
    { id: 'privacy', text: 'Privacy' },
    { id: 'questions', text: 'Questions' },
  ];
  protected readonly steps = [
    { icon: 'person_add', title: 'Create your account', text: 'Your name, mobile number and email, then choose a PIN.' },
    { icon: 'share', title: 'Invite your home', text: 'Name your group and share its code. Using it alone is fine too.' },
    { icon: 'add_circle_outline', title: 'Add your first expense', text: "Amount, category and shop. That's all it needs." },
  ];
  protected readonly questions = [
    { q: 'Is it free?', a: 'Yes. There is no paid plan and there are no ads.' },
    { q: 'Do I have to connect my bank?', a: 'No. You add your expenses yourself, one at a time or a whole list at once.' },
    { q: 'Can I use it alone?', a: 'Yes. Create a group just for yourself. You can invite others later with the group code.' },
    {
      q: 'Who can see my expenses?',
      a: 'Only the people approved into your group. The person who runs the app manages accounts and does not see your expenses in the app.',
    },
    {
      q: 'Can my family see my salary?',
      a: 'Salaries are part of the shared plan, so members of your group can see them after confirming with their own PIN or Face ID.',
    },
    { q: 'Does it work without internet?', a: 'No. You need a connection to see and save expenses. The app tells you when you are offline.' },
    {
      q: 'What happens if I leave?',
      a: 'You can export the data first. Your expenses stay in the group so its totals remain right, and your private notes are deleted.',
    },
  ];

  constructor() {
    onScroll((scroller) => this.look(scroller));
    // Signed in after all: no mark on this device yet, or signed in in another tab (AC3).
    effect(() => {
      const me = this.auth.me();
      if (me) void this.router.navigateByUrl(homeUrl(me), { replaceUrl: true });
    });
    const onTheme = () => this.deviceIsDark.set(this.deviceDark.matches);
    this.deviceDark.addEventListener('change', onTheme);
    inject(DestroyRef).onDestroy(() => {
      this.deviceDark.removeEventListener('change', onTheme);
      // The shell keeps its scroll position between pages, and this page is long: the next one starts at its top.
      this.scroller?.scrollTo(0, 0);
    });
  }

  ngAfterViewInit(): void {
    this.scroller = this.host.closest('mat-sidenav-content');
    const id = this.route.snapshot.fragment; // opened as /welcome#questions
    if (id) this.show(id, false);
  }

  private look(scroller: HTMLElement): void {
    const { scrollTop, scrollHeight, clientHeight: screen } = scroller;
    const part = (selector: string) => this.host.querySelector<HTMLElement>(selector)!;
    const still = prefersReducedMotion();
    const set = (el: HTMLElement, name: string, value: number) => el.style.setProperty(name, value.toFixed(3));
    this.solid.set(scrollTop > 40);
    set(part('.header'), '--read', between(scrollTop / Math.max(1, scrollHeight - screen)));
    set(part('.stage'), '--h', still ? 0 : between(scrollTop / screen));
    const steps = part('.steps');
    const done = still ? 1 : between((screen * 0.8 - steps.getBoundingClientRect().top) / (screen * 0.45));
    set(steps, '--s', done);
    this.stepsDone.set(this.steps.filter((_, i) => done > i * 0.42 + 0.05).length);
    const last = part('.last');
    set(last, '--e', still ? 1 : between((screen - last.getBoundingClientRect().top) / screen));

    this.reading.set(this.links.filter((l) => part(`#${l.id}`).getBoundingClientRect().top < screen * 0.45).at(-1)?.id ?? '');
    const link = part('.header__nav').querySelectorAll('a')[this.links.findIndex((l) => l.id === this.reading())];
    const mark = part('.header__mark').style;
    mark.opacity = link ? '1' : '0';
    if (!link) return;
    mark.width = `${link.offsetWidth}px`;
    mark.translate = `${link.offsetLeft}px`;
  }

  /** Scrolls to a part and moves the keyboard focus there. The router alone does neither, nor anything on a second press. */
  protected show(id: string, smooth = !prefersReducedMotion()): void {
    if (!this.links.some((l) => l.id === id)) return;
    const part = this.host.querySelector<HTMLElement>(`#${id}`);
    part?.focus({ preventScroll: true });
    part?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }
}
