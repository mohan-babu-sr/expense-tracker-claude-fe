import { DOCUMENT } from '@angular/common';
import { AfterViewInit, Component, DestroyRef, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { SettingsService } from '../../../core/services/settings.service';
import { prefersReducedMotion } from '../../../shared/utils/motion';

/**
 * The public front page in a browser (v21.0, R113, design §72; approved picture I14). It is drawn before the server has
 * answered "who am I?", so nothing here may need the server.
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

  /** Only the picture of the theme in use is loaded (AC6). */
  protected readonly picture = computed(() => {
    const theme = this.settings.settings().theme;
    const dark = theme === 'system' ? this.deviceIsDark() : theme === 'dark';
    return `landing/home-${dark ? 'dark' : 'light'}.webp`;
  });

  protected readonly links = [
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

  /** Scrolls to a part and moves the keyboard focus there. The router alone does neither, nor anything on a second press. */
  protected show(id: string, smooth = !prefersReducedMotion()): void {
    if (!this.links.some((l) => l.id === id)) return;
    const part = this.host.querySelector<HTMLElement>(`#${id}`);
    part?.focus({ preventScroll: true });
    part?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }
}
