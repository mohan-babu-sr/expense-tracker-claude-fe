import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { SKIP_ERROR_SNACKBAR, SKIP_LOADING } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/**
 * The admin's nav badges: unread **Feedback** (v17.7 R82 AC8, design §42.9) and unseen **Activity** problems
 * (v17.8 R83 AC9, design §43.9). (Was FeedbackBadgeService.)
 *
 * Kept apart from AdminService on purpose: the nav bars (in the first page load) only need these numbers, while the
 * admin's list / read / delete calls stay in the lazy admin chunk. A signed-in admin's counts are read once here (two
 * quiet calls); AdminService's calls keep them up to date afterwards (`setFeedback` / `setActivity`).
 */
@Injectable({ providedIn: 'root' })
export class AdminBadgeService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** 0 for users, the signed-out and an admin who must still change the initial password (the API would 403). */
  readonly feedbackUnread = signal(0);
  readonly activityUnseen = signal(0);

  constructor() {
    effect(() => {
      const me = this.auth.me();
      const ready = me?.kind === 'admin' && !me.mustChangePassword;
      untracked(() => {
        if (ready) return this.refresh();
        this.feedbackUnread.set(0);
        this.activityUnseen.set(0);
      });
    });
  }

  setFeedback(unread: number): void {
    this.feedbackUnread.set(unread);
  }

  setActivity(unseen: number): void {
    this.activityUnseen.set(unseen);
  }

  /** Quiet background reads: no loading bar, no error snackbar (a badge just stays as it was). */
  private refresh(): void {
    const context = new HttpContext().set(SKIP_ERROR_SNACKBAR, true).set(SKIP_LOADING, true);
    // No feedback count endpoint (§42.4): the first page of the list carries `unread`.
    this.http.get<{ unread: number }>(`${API_URL}/admin/feedback`, { context }).subscribe({
      next: (page) => this.feedbackUnread.set(page.unread),
      error: () => undefined,
    });
    this.http.get<{ unseen: number }>(`${API_URL}/admin/activity/unseen`, { context }).subscribe({
      next: (r) => this.activityUnseen.set(r.unseen),
      error: () => undefined,
    });
  }
}
