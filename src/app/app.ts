import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { routeFlag } from './core/layout/route-flag';
import { AuthService } from './core/services/auth.service';

/** After this long without an answer, explain the wait (Render free plan wakes up slowly) — design §8.5. */
const WAKE_UP_HINT_MS = 3000;

/**
 * Root component. Shows a small splash until the start-up "who am I?" check answers, then the shell —
 * so a signed-out visitor never sees the navigation flash before being sent to Welcome.
 */
@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  standalone: false,
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly slow = signal(false);

  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  /**
   * v21.0 (R113 AC3, design §72.3): the landing page is open and needs no answer from the server. False as soon as another
   * page is asked for, so pressing Sign in shows the start-up page while its guard waits.
   */
  protected readonly landing = signal(false);
  /**
   * The page asked for last; first the URL the app was opened with. Kept here because the router may end up
   * somewhere else while the server is unreachable (guards refuse).
   */
  private wanted = (() => {
    const { pathname, search, hash } = this.document.location;
    return pathname + search + hash;
  })();

  constructor() {
    const timer = setTimeout(() => this.slow.set(true), WAKE_UP_HINT_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.wanted = e.url;
        if (/^\/welcome($|[?#])/.test(e.url)) return;
        if (this.landing() && this.auth.unreachable()) void this.auth.tryAgain(); // the last try may be minutes old
        this.landing.set(false);
      } else if (e instanceof NavigationEnd) this.landing.set(routeFlag(this.router.routerState.snapshot.root, 'quiet'));
    });
    let wasUnreachable = false;
    effect(() => {
      const unreachable = this.auth.unreachable();
      if (wasUnreachable && !unreachable) untracked(() => this.open());
      wasUnreachable = unreachable;
    });
  }

  /**
   * v20.0 (R108 AC3): the server answered after all → the page asked for, so a deep link like /expenses
   * isn't lost. The guards refused it before; now they decide as at a normal start.
   */
  private open(): void {
    void this.router.navigateByUrl(this.wanted, { onSameUrlNavigation: 'reload', replaceUrl: true });
  }
}
