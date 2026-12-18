import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, switchMap, tap } from 'rxjs';
import { CurrentGroup, GroupSettings } from '../../shared/models';
import { SKIP_ERROR_SNACKBAR, skipErrorSnackbar, skipLoading } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/**
 * The signed-in member's group (R13 AC7, AC9; design §8.5): code, members, pending join requests.
 *
 * One cached copy for the whole app, so the expense form, the filter, the Settings page and the
 * nav badge all agree without each fetching. It loads by itself when an ACTIVE member signs in
 * (pending users and the admin get 403 from this endpoint) and is cleared on sign-out.
 */
@Injectable({ providedIn: 'root' })
export class GroupService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${API_URL}/groups/current`;
  private readonly state = signal<CurrentGroup | null>(null);

  readonly group = this.state.asReadonly();
  /** Active members A–Z — the "Spent by" choices (R13 AC9). */
  readonly members = computed(() => this.state()?.members ?? []);
  readonly pending = computed(() => this.state()?.pending ?? []);
  /** Drives the badge on the Settings nav item (R13 AC7). */
  readonly pendingCount = computed(() => this.pending().length);

  /**
   * R42 / R43 AC1 (v12, design §21.4). Until GET /groups/current has loaded, /auth/me's group carries the same two
   * fields, so rows are marked from the very first paint.
   */
  private readonly countFields = computed(() => this.state() ?? this.auth.userMe()?.group ?? null);
  /** THE not-counted category (whatever the setting) — the Categories switch and Settings show it. */
  readonly notCountedCategoryId = computed(() => this.countFields()?.notCountedCategoryId ?? null);
  /** Owner's setting (R43 AC1); missing = on (the server default). */
  readonly excludeNotCounted = computed(() => this.countFields()?.excludeNotCounted !== false);
  /**
   * The single client-side truth: the category whose expenses are muted, chipped and left out — null when there is
   * none or the setting is off (then everything looks and counts as before).
   */
  readonly excludedCategoryId = computed(() => (this.excludeNotCounted() ? this.notCountedCategoryId() : null));

  /** True when this category's expenses are currently "not counted". */
  isExcluded(categoryId: string | null | undefined): boolean {
    return !!categoryId && categoryId === this.excludedCategoryId();
  }

  /**
   * The signed-in ACTIVE member and their group, else null. A string, so renaming yourself doesn't re-trigger a load;
   * v17.6: the group is part of it, so leaving, being removed or joining another group reloads (or clears) the copy.
   */
  private readonly activeMemberId = computed(() => {
    const m = this.auth.userMe();
    return m?.status === 'active' && m.group ? `${m.user.id}|${m.group.id}` : null;
  });

  constructor() {
    effect(() => {
      const id = this.activeMemberId();
      // untracked: only the account switching should re-run this, not the request's own state updates.
      untracked(() => {
        this.state.set(null); // never show the previous account's group
        if (id) this.refresh().subscribe({ error: () => undefined });
      });
    });
  }

  /**
   * Re-reads the group (e.g. when Settings opens, to see new join requests).
   * Background request: no progress bar and no error snackbar.
   */
  refresh(): Observable<CurrentGroup> {
    const context = skipLoading().set(SKIP_ERROR_SNACKBAR, true);
    return this.http.get<CurrentGroup>(this.url, { context }).pipe(tap((g) => this.state.set(g)));
  }

  /** R43 AC1 (owner only): leave the not-counted category out of totals or not. Then reloads the group. */
  updateSettings(excludeNotCounted: boolean): Observable<CurrentGroup> {
    return this.http
      .put<GroupSettings>(`${this.url}/settings`, { excludeNotCounted })
      .pipe(switchMap(() => this.refresh()));
  }

  /** Pending → active member; then reloads so the lists and badge update. */
  approve(userId: string): Observable<CurrentGroup> {
    return this.http.post<void>(`${this.url}/pending/${userId}/approve`, {}).pipe(switchMap(() => this.refresh()));
  }

  // ---- v17.6 owner tools (R81 AC1–AC4, design §41.3) — each answers with the whole group, so the copy is replaced ----

  /** Rename the group (1–40 characters). The welcome line and Settings read the name from /auth/me too → refreshed. */
  rename(name: string): Observable<CurrentGroup> {
    return this.ownerCall(this.http.put<CurrentGroup>(this.url, { name }, { context: skipErrorSnackbar() }));
  }

  /** A new invite code. Taken → 409 `{ errors: { code } }` (the sheet shows it on its field); 10 tries an hour. */
  changeCode(code: string): Observable<CurrentGroup> {
    return this.ownerCall(this.http.put<CurrentGroup>(`${this.url}/code`, { code }, { context: skipErrorSnackbar() }));
  }

  /** Hand the owner role to another member; I become a member (my role comes from /auth/me → refreshed). */
  makeOwner(userId: string): Observable<CurrentGroup> {
    return this.ownerCall(this.http.post<CurrentGroup>(`${this.url}/members/${userId}/make-owner`, {}));
  }

  /** Take someone out of the group (they keep their account). */
  removeMember(userId: string): Observable<CurrentGroup> {
    return this.http.post<CurrentGroup>(`${this.url}/members/${userId}/remove`, {}).pipe(tap((g) => this.state.set(g)));
  }

  /** Stores the answer, then re-reads /auth/me (group name / code / my role live there too). */
  private ownerCall(request: Observable<CurrentGroup>): Observable<CurrentGroup> {
    return request.pipe(
      tap((g) => this.state.set(g)),
      tap(() => this.auth.refresh().subscribe({ error: () => undefined })),
    );
  }

  /** Deletes the pending account (R13 AC2); then reloads. */
  reject(userId: string): Observable<CurrentGroup> {
    return this.http.post<void>(`${this.url}/pending/${userId}/reject`, {}).pipe(switchMap(() => this.refresh()));
  }
}
