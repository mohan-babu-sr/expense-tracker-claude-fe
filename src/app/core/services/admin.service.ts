import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import {
  ActivityPage,
  ActivityQuery,
  AdminFeedbackPage,
  AdminGroup,
  AdminUser,
  AdminUserCreate,
  AdminUserQuery,
  AdminUserUpdate,
  DeletePreview,
} from '../../shared/models';
import { skipErrorSnackbar } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AdminBadgeService } from './admin-badge.service';

/** Simple account actions: POST /admin/users/:id/<action> → 204. */
export type AdminUserAction = 'approve' | 'reject' | 'disable' | 'enable';

/**
 * /api/admin (R13 AC5–AC6, design §8.3). Accounts and groups only — the admin never sees expenses.
 * `context`: pass skipErrorSnackbar() when a form shows the error under its field instead.
 */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/admin`;
  private readonly badge = inject(AdminBadgeService);

  /** 204; the server also sends a fresh session cookie (other admin sessions are signed out). */
  changePassword(currentPassword: string, newPassword: string, context?: HttpContext): Observable<void> {
    return this.http.put<void>(`${this.url}/password`, { currentPassword, newPassword }, { context });
  }

  /** v19.8 (R106 AC3): the name the admin signs in with; other sessions stay. */
  changeUsername(username: string, currentPassword: string, context?: HttpContext): Observable<void> {
    return this.http.put<void>(`${this.url}/username`, { username, currentPassword }, { context });
  }

  // ---- groups ----

  listGroups(): Observable<AdminGroup[]> {
    return this.http.get<AdminGroup[]>(`${this.url}/groups`);
  }

  /** Also seeds the default categories (R13 AC10). */
  createGroup(name: string, code: string, context?: HttpContext): Observable<AdminGroup> {
    return this.http.post<AdminGroup>(`${this.url}/groups`, { name, code }, { context });
  }

  /** v18.4 (R91 AC3): only a group without active members (else 409); its data, disabled accounts and requests go too. */
  deleteGroup(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/groups/${id}`);
  }

  // ---- users ----

  listUsers(query: AdminUserQuery = {}): Observable<AdminUser[]> {
    let params = new HttpParams();
    if (query.q?.trim()) params = params.set('q', query.q.trim());
    if (query.groupId) params = params.set('groupId', query.groupId);
    if (query.status) params = params.set('status', query.status);
    return this.http.get<AdminUser[]>(`${this.url}/users`, { params });
  }

  /** Active at once (R13 AC6). */
  createUser(input: AdminUserCreate, context?: HttpContext): Observable<AdminUser> {
    return this.http.post<AdminUser>(`${this.url}/users`, input, { context });
  }

  updateUser(id: string, input: AdminUserUpdate, context?: HttpContext): Observable<AdminUser> {
    return this.http.put<AdminUser>(`${this.url}/users/${id}`, input, { context });
  }

  /** "Forgot PIN" (R13 AC4): sets a new PIN, unlocks the account and signs it out everywhere. */
  resetPin(id: string, pin: string, context?: HttpContext): Observable<void> {
    return this.http.post<void>(`${this.url}/users/${id}/reset-pin`, { pin }, { context });
  }

  /** R61 AC9: for a user who lost their mailbox — they can add a new email in Settings. */
  removeEmail(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/users/${id}/email`);
  }

  /** R26 AC9: removes all of a user's fingerprint / Face ID devices (lost phone). PIN and sessions unchanged. */
  removePasskeys(id: string): Observable<{ removed: number }> {
    return this.http.delete<{ removed: number }>(`${this.url}/users/${id}/passkeys`);
  }

  /** v18.4 (R91 AC4): what deleting this account does — the same plan as the person's own Delete my account. */
  deletePreview(id: string): Observable<DeletePreview> {
    return this.http.get<DeletePreview>(`${this.url}/users/${id}/delete-preview`, { context: skipErrorSnackbar() });
  }

  /** `withGroup`: the admin was told that the whole group goes; without it the server refuses that case (409). */
  deleteUser(id: string, withGroup: boolean): Observable<void> {
    const params = new HttpParams().set('withGroup', withGroup);
    return this.http.delete<void>(`${this.url}/users/${id}`, { params, context: skipErrorSnackbar() });
  }

  userAction(id: string, action: AdminUserAction): Observable<void> {
    return this.http.post<void>(`${this.url}/users/${id}/${action}`, {});
  }

  // ---- feedback (v17.7, R82 AC8, design §42.4 / §42.9) ----

  /** 50 a page, newest first; `before` = the last id shown (Load more). Updates the tab's badge. */
  listFeedback(before?: string): Observable<AdminFeedbackPage> {
    const params = before ? new HttpParams().set('before', before) : undefined;
    return this.http
      .get<AdminFeedbackPage>(`${this.url}/feedback`, { params })
      .pipe(tap((page) => this.badge.setFeedback(page.unread)));
  }

  /** ≤ 50 ids a call (server rule); answers the new unread count, which the badge takes. */
  markFeedbackRead(ids: readonly string[]): Observable<{ unread: number }> {
    return this.http
      .post<{ unread: number }>(`${this.url}/feedback/read`, { ids })
      .pipe(tap((r) => this.badge.setFeedback(r.unread)));
  }

  deleteFeedback(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/feedback/${id}`);
  }

  // ---- activity (v17.8, R83 AC7–AC9, design §43.8 / §43.9) ----

  /** 50 a page, newest first; `before` = the last row's time (Load more). Tiles come with the first page only. */
  activity(query: ActivityQuery = {}): Observable<ActivityPage> {
    let params = new HttpParams();
    if (query.job) params = params.set('job', query.job);
    if (query.problems) params = params.set('problems', '1');
    if (query.before) params = params.set('before', query.before);
    return this.http
      .get<ActivityPage>(`${this.url}/activity`, { params })
      .pipe(tap((page) => this.badge.setActivity(page.unseen)));
  }

  /** v17.9 (R84 AC8): one problem's details opened → read; the menu badge takes the new count. */
  markActivityRead(key: string): Observable<{ unseen: number }> {
    return this.http
      .post<{ unseen: number }>(`${this.url}/activity/read`, { key })
      .pipe(tap((r) => this.badge.setActivity(r.unseen)));
  }

  /** v17.9 (R84 AC8): Mark all read. */
  markAllActivityRead(): Observable<{ unseen: number }> {
    return this.http
      .post<{ unseen: number }>(`${this.url}/activity/read-all`, {})
      .pipe(tap((r) => this.badge.setActivity(r.unseen)));
  }
}
