import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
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
   * The URL the app was opened with. Captured here because the root component exists before the first
   * navigation finishes; when the server is unreachable the router may end up somewhere else (guards refuse).
   */
  private readonly startUrl = (() => {
    const { pathname, search, hash } = this.document.location;
    return pathname + search + hash;
  })();

  constructor() {
    const timer = setTimeout(() => this.slow.set(true), WAKE_UP_HINT_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    let wasUnreachable = false;
    effect(() => {
      const unreachable = this.auth.unreachable();
      if (wasUnreachable && !unreachable) untracked(() => this.open());
      wasUnreachable = unreachable;
    });
  }

  /**
   * v20.0 (R108 AC3): the server answered after all → the page the app was opened with, so a deep link like /expenses
   * isn't lost. The guards refused it before; now they decide as at a normal start.
   */
  private open(): void {
    void this.router.navigateByUrl(this.startUrl, { onSameUrlNavigation: 'reload', replaceUrl: true });
  }
}
