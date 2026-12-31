import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, forkJoin, merge, of } from 'rxjs';
import { CardDue, Upcoming } from '../../shared/models';
import { backgroundContext } from '../interceptors/http-context.tokens';
import { dueLevel } from '../../shared/pipes/days-left.pipe';
import { CardService } from './card.service';
import { AuthService } from './auth.service';
import { InstallService } from './install.service';
import { SettingsService } from './settings.service';
import { UpcomingService } from './upcoming.service';

/** The Badging API (Chromium desktop installed apps, iOS home-screen apps) — not in every TS lib yet. */
type BadgingNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** R56 AC2: what the badge counts — open items overdue or due within 7 days. */
export function badgeCount(items: readonly Upcoming[], cards: readonly CardDue[] = []): number {
  const soon = (day: string) => dueLevel(day) !== 'later';
  return items.filter((u) => !u.doneAt && soon(u.dueDate)).length + cards.filter((c) => soon(c.dueOn)).length; // v26.0: my card bills
}

/**
 * The installed app's icon badge (v14.2, R56 AC2–AC3, design §25.9): the number of Upcoming items overdue or due in
 * the next 7 days. Only where the browser has the Badging API AND the app runs installed (a browser tab has no icon
 * to badge). Refreshed when a member is signed in, after any Upcoming change, when the app comes back to the front,
 * and when the setting changes; switched off / signed out / 0 → no badge.
 *
 * Not from push: the Angular service worker can't run our code when a push arrives, so the count is as of the last
 * time the app was open (documented limitation).
 */
@Injectable({ providedIn: 'root' })
export class AppBadgeService {
  private readonly document = inject(DOCUMENT);
  private readonly auth = inject(AuthService);
  private readonly settings = inject(SettingsService);
  private readonly install = inject(InstallService);
  private readonly upcoming = inject(UpcomingService);
  private readonly cards = inject(CardService);
  private readonly nav = this.document.defaultView?.navigator as BadgingNavigator | undefined;
  private request?: Subscription;
  /** Only this setting — a theme change mustn't recount. */
  private readonly enabled = computed(() => this.settings.settings().appBadge);

  /** The device can show a count on the app icon (the Settings toggle is shown only then). */
  readonly supported = typeof this.nav?.setAppBadge === 'function';

  constructor() {
    if (!this.supported) return;
    // Who is signed in, installed or not, and the setting → refresh.
    effect(() => {
      this.auth.userMe();
      this.install.isStandalone();
      this.enabled();
      untracked(() => this.refresh());
    });
    const destroyRef = inject(DestroyRef);
    merge(this.upcoming.changed$, this.cards.changed$).pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.refresh());
    const onVisible = () => this.document.visibilityState === 'visible' && this.refresh();
    this.document.addEventListener('visibilitychange', onVisible);
    destroyRef.onDestroy(() => this.document.removeEventListener('visibilitychange', onVisible));
  }

  /** Recounts from the open Upcoming list (one small request) and sets or clears the badge. */
  refresh(): void {
    if (!this.supported) return;
    this.request?.unsubscribe();
    const member = this.auth.userMe(); // the admin has no group, so no Upcoming
    if (!member || !this.install.isStandalone() || !this.enabled()) {
      this.show(0);
      return;
    }
    // In the background: no progress bar, no error snackbar, no sign-in redirect.
    this.request = forkJoin([this.upcoming.list('open', backgroundContext()), this.cards.due(backgroundContext())])
      .pipe(catchError(() => of(null))) // offline / signed out meanwhile: leave the badge as it was
      .subscribe((due) => due && this.show(badgeCount(...due)));
  }

  private show(count: number): void {
    const done = count > 0 ? this.nav?.setAppBadge?.(count) : this.nav?.clearAppBadge?.();
    done?.catch(() => undefined); // e.g. not allowed in this context — a badge is a nicety
  }
}
