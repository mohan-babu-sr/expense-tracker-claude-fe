import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { SKIP_ERROR_SNACKBAR, SKIP_LOADING } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/**
 * v17.7 (R82 AC8, design §42.9): the unread count on the admin's **Feedback** tab.
 *
 * Kept apart from AdminService on purpose: the nav bars (in the first page load) only need this number, while the
 * admin's list / read / delete calls stay in the lazy admin chunk. There is no count endpoint (§42.4) — the first
 * page of the list carries `unread`, so a signed-in admin's count is read once here, and AdminService's feedback
 * calls keep it up to date afterwards (`set`).
 */
@Injectable({ providedIn: 'root' })
export class FeedbackBadgeService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /** 0 for users, the signed-out and an admin who must still change the initial password (the API would 403). */
  readonly unread = signal(0);

  constructor() {
    effect(() => {
      const me = this.auth.me();
      const ready = me?.kind === 'admin' && !me.mustChangePassword;
      untracked(() => (ready ? this.refresh() : this.unread.set(0)));
    });
  }

  set(unread: number): void {
    this.unread.set(unread);
  }

  /** A quiet background read: no loading bar, no error snackbar (the badge just stays as it was). */
  private refresh(): void {
    const context = new HttpContext().set(SKIP_ERROR_SNACKBAR, true).set(SKIP_LOADING, true);
    this.http.get<{ unread: number }>(`${API_URL}/admin/feedback`, { context }).subscribe({
      next: (page) => this.unread.set(page.unread),
      error: () => undefined,
    });
  }
}
