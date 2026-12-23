import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwPush } from '@angular/service-worker';
import { BehaviorSubject, Observable, Subscription, delay, finalize, first, switchMap, tap } from 'rxjs';
import { NotificationFilter, NotificationPage } from '../../shared/models';
import { SKIP_AUTH_REDIRECT, SKIP_ERROR_SNACKBAR, SKIP_LOADING } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/** The server keeps the row just AFTER the phone accepted the push, so the count is read a moment later. */
const AFTER_PUSH_MS = 1500;

/**
 * The member's Notifications list and the bell's unread count (v17.9, R84 AC2–AC4, design §44.4).
 * (`NotificationService` is something else: the app's snackbar messages.)
 *
 * The count is read quietly when a member signs in, when the app comes back to the front and when a push arrives
 * while it is open; the page's own calls keep it right in between. The admin, a pending person and someone without a
 * group get no calls (the API would answer 403).
 */
@Injectable({ providedIn: 'root' })
export class NotificationInboxService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly url = `${API_URL}/notifications`;
  private request?: Subscription;

  private readonly count = signal(0);
  /** How many "read" calls are still on their way (R90 AC5). */
  private readonly reading$ = new BehaviorSubject(0);
  readonly unread = this.count.asReadonly();

  /** The signed-in ACTIVE member and their group, else null (a string: renaming yourself doesn't re-read). */
  private readonly memberKey = computed(() => {
    const me = this.auth.userMe();
    return me?.status === 'active' && me.group ? `${me.user.id}|${me.group.id}` : null;
  });
  /** Who has a bell. */
  readonly available = computed(() => this.memberKey() !== null);

  constructor() {
    effect(() => {
      this.memberKey();
      untracked(() => {
        this.count.set(0); // never the previous account's count
        this.refresh();
      });
    });
    inject(SwPush)
      .messages.pipe(delay(AFTER_PUSH_MS), takeUntilDestroyed())
      .subscribe(() => this.refresh());
    const onVisible = () => {
      if (this.document.visibilityState === 'visible') this.refresh();
    };
    this.document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('visibilitychange', onVisible));
  }

  /** Re-reads the count in the background: no progress bar, no error message (it just stays as it was). */
  refresh(): void {
    this.request?.unsubscribe();
    if (!this.available()) return;
    this.request = this.http
      .get<{ unread: number }>(`${this.url}/unread`, { context: this.quiet() })
      .subscribe({ next: (r) => this.count.set(r.unread), error: () => undefined });
  }

  /**
   * `before` = the last row's time (Load more). Waits for a "read" still on its way: asked earlier, the server could
   * answer that the row just opened is unread (quick Back on a slow connection).
   */
  list(filter: NotificationFilter, before?: string): Observable<NotificationPage> {
    let params = new HttpParams().set('filter', filter);
    if (before) params = params.set('before', before);
    return this.reading$.pipe(
      first((n) => n === 0),
      switchMap(() => this.http.get<NotificationPage>(this.url, { params })),
      tap((page) => this.setCount(page.unread)),
    );
  }

  /** One row opened: the count drops at once, then takes the server's answer. Quiet — the row's page is opening. */
  read(id: string): void {
    this.setCount(Math.max(0, this.count() - 1));
    this.reading$.next(this.reading$.value + 1);
    this.http
      .post<{ unread: number }>(`${this.url}/${id}/read`, {}, { context: this.quiet() })
      .pipe(finalize(() => this.reading$.next(this.reading$.value - 1)))
      .subscribe({
        next: (r) => this.setCount(r.unread),
        error: () => this.refresh(), // e.g. cleared on another device meanwhile
      });
  }

  readAll(): Observable<{ unread: number }> {
    return this.http
      .post<{ unread: number }>(`${this.url}/read-all`, {})
      .pipe(tap((r) => this.setCount(r.unread)));
  }

  /** Clear all: the whole list, on all my devices. */
  clear(): Observable<void> {
    return this.http.delete<void>(this.url).pipe(tap(() => this.setCount(0)));
  }

  /** An answer about the list is newer than a count still on its way → that one is dropped. */
  private setCount(unread: number): void {
    this.request?.unsubscribe();
    this.count.set(unread);
  }

  private quiet(): HttpContext {
    return new HttpContext().set(SKIP_LOADING, true).set(SKIP_ERROR_SNACKBAR, true).set(SKIP_AUTH_REDIRECT, true);
  }
}
