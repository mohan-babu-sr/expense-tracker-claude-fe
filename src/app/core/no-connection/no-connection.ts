import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ViewEncapsulation, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { ConnectionService } from '../services/connection.service';

/** The server page asks again by itself after this many seconds on the screen. */
const RETRY_AFTER_S = 20;
/** A failed try shows "Trying…" at least this long; offline it fails at once and the tap would seem to do nothing. */
const MIN_TRY_MS = 600;

/**
 * v20.0 (R108 AC1–AC3, design §67): shown instead of the app when the start-up "who am I?" check got no answer. Two causes,
 * two pages: the device is offline, or it is online and our server is silent. In the first bundle on purpose: a lazy
 * file could not be fetched when this is needed.
 */
@Component({
  selector: 'app-no-connection',
  standalone: false,
  templateUrl: './no-connection.html',
  styleUrl: './no-connection.scss',
  encapsulation: ViewEncapsulation.None,
})
export class NoConnection {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  protected readonly online = inject(ConnectionService).online;
  protected readonly trying = signal(false);
  protected readonly secondsLeft = signal(RETRY_AFTER_S);
  protected readonly failures = signal(0);
  /** For screen readers, after the user's own try only: hearing every automatic one would be noise. */
  protected readonly result = signal('');

  constructor() {
    let first = true;
    effect(() => {
      const online = this.online();
      untracked(() => {
        if (online && !first) void this.tryAgain(); // back online → continue by itself (AC1)
        first = false;
      });
    });

    const timer = setInterval(() => this.tick(), 1000);
    const onVisible = () => {
      if (!this.document.hidden && this.online()) void this.tryAgain();
    };
    this.document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.document.removeEventListener('visibilitychange', onVisible);
    });
  }

  private tick(): void {
    if (this.document.hidden || this.trying() || !this.online()) return;
    this.secondsLeft.update((s) => s - 1);
    if (this.secondsLeft() <= 0) void this.tryAgain();
  }

  protected async tryAgain(byUser = false): Promise<void> {
    if (this.trying()) return;
    this.trying.set(true);
    this.result.set('');
    const shown = new Promise((done) => setTimeout(done, MIN_TRY_MS));
    if (await this.auth.tryAgain()) return; // the root component opens the app
    await shown;
    if (this.online()) this.failures.update((n) => n + 1);
    this.secondsLeft.set(RETRY_AFTER_S);
    this.trying.set(false);
    if (byUser) this.result.set('Still no answer');
  }
}
