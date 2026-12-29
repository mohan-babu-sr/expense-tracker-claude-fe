import { HttpClient, HttpContext, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Injectable, Injector, computed, effect, inject, signal } from '@angular/core';
import { Observable, catchError, firstValueFrom, from, map, mergeMap, of, retry, tap, throwError, timer } from 'rxjs';
import {
  CodeSent,
  DeleteConfirm,
  DeletePreview,
  Me,
  AppUser,
  RegisterGroup,
  RegisterInput,
  SafeToSpendMode,
  SignUpCodeSent,
  UserMe,
  UserPrefs,
} from '../../shared/models';
import { authFormContext, skipErrorSnackbar } from '../interceptors/http-context.tokens';
import { APP_VERSION } from '../app-version';
import { LEGAL } from '../legal';
import { API_URL } from './api-url';
import { PushService } from './push.service';
import { clearAddSeveralDrafts } from '../../shared/utils/add-several-drafts';
import { clearNoteDrafts } from '../../shared/utils/note-drafts';
import { clearShapes } from '../../shared/utils/page-shape';
import { clearSignedIn, markSignedIn } from '../../shared/utils/signed-in-mark';

/** The expense's member left the group (or the account is gone) — R23 AC5. */
function isFormerPayer(item: { user?: { active?: boolean } | null }): boolean {
  return item.user == null || item.user.active === false;
}

/** A 401 from /auth/me: there is no valid session on this device. */
function isSignedOut(err: unknown): boolean {
  return err instanceof HttpErrorResponse && err.status === 401;
}

/**
 * v18.4 (R91 AC5–AC6): must read and agree first — added by the admin, or the texts changed since they agreed. An account from
 * before v17.3 (null) is asked only once the texts change (R78 AC5); an older server sends neither field.
 */
export function mustAgree(me: Me | null): boolean {
  if (me?.kind !== 'user') return false;
  const { mustAgree: added, consentVersion } = me.user;
  return !!added || (consentVersion !== undefined && (consentVersion ?? 1) < LEGAL.version);
}

/**
 * Where a person belongs (design §8.5): signed out → Welcome, admin → admin panel, waiting → pending page;
 * v17.6 (R81 AC7): no group (left or removed) → "no group yet".
 */
export function homeUrl(me: Me | null): string {
  if (!me) return '/welcome';
  if (me.kind === 'admin') return '/admin';
  if (mustAgree(me)) return '/agree';
  if (me.status === 'pending') return '/pending';
  return me.group ? '/dashboard' : '/no-group';
}

/** Render free plan: a sleeping server answers 502–504 (or nothing) for up to ~a minute while it wakes. */
const isWakingUp = (err: unknown) => err instanceof HttpErrorResponse && [0, 502, 503, 504].includes(err.status);

/**
 * Who is signed in (R13, design §8.5). The session itself is an httpOnly cookie the browser sends
 * automatically — JavaScript can't (and needn't) read it. This service only keeps the `Me` answer.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly state = signal<Me | null>(null);
  private readonly loadedState = signal(false);
  private readonly unreachableState = signal(false);
  private loading: Promise<void> | null = null;

  /** Current account, or null when signed out. */
  readonly me = this.state.asReadonly();
  /** False until the start-up "who am I?" check has answered (the app shows a splash meanwhile). */
  readonly loaded = this.loadedState.asReadonly();
  /**
   * True when the start-up check couldn't reach the server at all (offline, or the API is down). NOT the same as
   * signed out — the session cookie may be perfectly valid — so the app shows "Can't reach the server" instead of
   * the Welcome page (R16 AC4, design §11.2).
   */
  readonly unreachable = this.unreachableState.asReadonly();
  /** The signed-in user (not admin), or null. */
  readonly userMe = computed(() => {
    const me = this.state();
    return me?.kind === 'user' ? (me as UserMe) : null;
  });
  /**
   * True for the group owner (R15 AC5) — only used to hide buttons. The server's requireOwner (403) is
   * the real rule, so a member who edits this in DevTools still can't change anything.
   */
  readonly isOwner = computed(() => this.userMe()?.user.role === 'owner');
  /** R43 AC2 (v12): how Safe to spend treats upcoming payments — personal; missing (older server) = 'ignore'. */
  readonly safeToSpend = computed<SafeToSpendMode>(() => this.userMe()?.user.prefs?.safeToSpend ?? 'ignore');

  constructor() {
    effect(() => {
      if (this.state()) markSignedIn(); // R113 AC3
    });
    // R106 AC4: a session that only ended keeps its rows for the same person; somebody else signs in → they go.
    effect(() => {
      const id = this.userMe()?.user.id;
      if (id) clearAddSeveralDrafts(id);
    });
  }

  /**
   * Loads `Me` once (started at app start; guards await it). Retries while the server wakes up — unless the
   * device itself says it's offline, then there's nothing to wait for. Still no answer → `unreachable`;
   * any other failure (401) counts as "signed out".
   */
  ensureLoaded(): Promise<void> {
    return (this.loading ??= this.whoAmI(6));
  }

  /** v20.0 (R108 AC3): one more start-up check, without a page reload. True = the server answered (signed in or not). */
  async tryAgain(): Promise<boolean> {
    await (this.loading = this.whoAmI(0));
    return !this.unreachable();
  }

  private whoAmI(retries: number): Promise<void> {
    const deviceOnline = () => navigator.onLine !== false;
    return firstValueFrom(
      this.fetchMe().pipe(
        retry({ count: retries, delay: (err) => (isWakingUp(err) && deviceOnline() ? timer(5000) : throwError(() => err)) }),
        map((me): { me: Me | null; unreachable: boolean; signedOut: boolean } => ({ me, unreachable: false, signedOut: false })),
        catchError((err: unknown) =>
          of({ me: null, unreachable: isWakingUp(err), signedOut: isSignedOut(err) }),
        ),
      ),
    ).then(({ me, unreachable, signedOut }) => {
      // v13.3 (SEC-AUTH-003): the session ended elsewhere (expired, "sign out everywhere") — note drafts left on this
      // device must not wait for the next user. Only on a real 401: offline/waking-up keeps them for the next try.
      if (signedOut) this.forgetOnDevice();
      this.state.set(me);
      this.unreachableState.set(unreachable);
      this.loadedState.set(true);
    });
  }

  /** Re-reads `Me` (e.g. "Check again" on the pending page). */
  refresh(): Observable<Me | null> {
    return this.fetchMe().pipe(
      catchError((err: unknown) => (isSignedOut(err) ? of(null) : throwError(() => err))),
      tap((me) => {
        if (!me) this.forgetOnDevice(); // v13.3 (SEC-AUTH-003), as in ensureLoaded
        this.state.set(me);
      }),
    );
  }

  login(mobile: string, pin: string): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/auth/login`, { mobile, pin }, { context: authFormContext() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /** R63: sign in with an email code — step 1. Always answers the same, whether or not an account uses the email. */
  signInEmailStart(email: string): Observable<void> {
    return this.http.post<void>(`${API_URL}/auth/sign-in/email/start`, { email }, { context: authFormContext() });
  }

  /** R63 step 2: the right code signs this device in (the PIN and other devices are untouched). */
  signInEmailVerify(email: string, code: string): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/auth/sign-in/email/verify`, { email, code }, { context: authFormContext() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /** Create account step 1 (R61 AC4): all checks, then the server emails a code. No account exists yet. */
  registerStart(input: RegisterInput): Observable<SignUpCodeSent> {
    return this.http.post<SignUpCodeSent>(`${API_URL}/auth/register/start`, input, { context: authFormContext() });
  }

  /** Create account step 2: the right code, with the token of the request that asked for it (R106 AC1), creates the account and signs in (same cookie as a PIN sign-in). */
  registerVerify(email: string, code: string, signUpToken: string): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/auth/register/verify`, { email, code, signUpToken }, { context: authFormContext() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /**
   * Forgot PIN step 1 (R61 AC5): `account` = mobile number or email. The server answers the same whether or not the
   * account exists (202), so this says nothing about it either.
   */
  forgotPin(account: string): Observable<void> {
    return this.http.post<void>(`${API_URL}/auth/forgot-pin`, { account }, { context: authFormContext() });
  }

  /** Forgot PIN step 2: code + new PIN → signed in here; every other device is signed out (R61 AC5). */
  resetPin(account: string, code: string, newPin: string): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/auth/reset-pin`, { account, code, newPin }, { context: authFormContext() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /**
   * Fingerprint / Face ID sign-in (R26 AC5, design §15.3): sends the device's signed answer; the server sets the
   * same session cookie as a PIN sign-in. The device prompt itself runs in PasskeyService.
   */
  passkeyLogin(response: unknown): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/webauthn/login/verify`, { response }, { context: authFormContext() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /** Keeps `me.passkeyCount` right after adding / removing a device (no extra request). */
  setPasskeyCount(count: number): void {
    const me = this.state();
    if (me?.kind === 'user') this.state.set({ ...me, passkeyCount: count });
  }

  adminLogin(username: string, password: string): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/auth/admin/login`, { username, password }, { context: authFormContext() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /**
   * Clears the cookie on the server; locally signed out even if that request fails.
   * R28 AC7: also stops notifications on THIS device — the server deletes its subscription, and the browser's copy
   * is dropped, so a shared phone doesn't keep getting this person's alerts.
   */
  logout(): Observable<unknown> {
    const push = this.push();
    const pushEndpoint = push.currentEndpoint();
    return this.http.post(`${API_URL}/auth/logout`, pushEndpoint ? { pushEndpoint } : null).pipe(
      catchError(() => of(null)),
      tap(() => {
        this.clear();
        clearAddSeveralDrafts();
        void push.forgetLocally();
      }),
    );
  }

  /**
   * R13 AC1a: ends EVERY session of this account (server bumps tokenVersion). Unlike logout(), a failure is
   * NOT treated as success — the other devices would still be signed in, so the caller must know.
   * The server also removes all notification devices (R28 AC7); this device forgets its subscription too.
   */
  logoutAll(): Observable<unknown> {
    return this.http.post(`${API_URL}/auth/logout-all`, null).pipe(
      tap(() => {
        this.clear();
        clearAddSeveralDrafts();
        void this.push().forgetLocally();
      }),
    );
  }

  /** Keeps `me.user` right after something of it was saved (no extra request). */
  patchUser(saved: Partial<Pick<AppUser, 'notify' | 'prefs' | 'setup'>>): void {
    const me = this.state();
    if (me?.kind === 'user') this.state.set({ ...me, user: { ...me.user, ...saved } });
  }

  /** PUT /me/prefs (R43 AC2), then keeps `me.user.prefs` in step — no extra /me request. */
  updatePrefs(prefs: UserPrefs): Observable<UserPrefs> {
    return this.http.put<UserPrefs>(`${API_URL}/me/prefs`, prefs).pipe(tap((saved) => this.patchUser({ prefs: saved })));
  }

  /**
   * PushService injects AuthService, so AuthService can't inject PushService in its constructor (circular).
   * Looking it up when signing out is fine — both exist by then.
   */
  private push(): PushService {
    return this.injector.get(PushService);
  }

  /** PUT /me — own name (mobile + group can't be changed, R13 AC4). */
  updateName(name: string, context?: HttpContext): Observable<Me> {
    return this.http.put<Me>(`${API_URL}/me`, { name }, { context }).pipe(tap((me) => this.state.set(me)));
  }

  /** v18.4 (R91 AC5–AC6): agreed to the texts as they are now. */
  agree(): Observable<Me> {
    return this.http
      .put<Me>(`${API_URL}/me/consent`, { version: LEGAL.version }, { context: skipErrorSnackbar() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /** Settings → Email (R61 AC7) step 1: current PIN + the new address → a code goes to that address. */
  emailStart(pin: string, email: string): Observable<CodeSent> {
    return this.http.post<CodeSent>(`${API_URL}/me/email/start`, { pin, email }, { context: skipErrorSnackbar() });
  }

  /** Step 2: the right code saves the email; `Me` comes back with it. */
  emailVerify(code: string): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/me/email/verify`, { code }, { context: skipErrorSnackbar() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /** PUT /me/pin: other devices are signed out and stop getting notifications; `endpoint` = this one keeps them (R89 AC3). */
  changePin(currentPin: string, newPin: string, context?: HttpContext): Observable<void> {
    const endpoint = this.push().currentEndpoint();
    return this.http.put<void>(`${API_URL}/me/pin`, { currentPin, newPin, ...(endpoint && { endpoint }) }, { context });
  }

  /**
   * POST /me/verify-pin (R22 AC2) — "is this my PIN?", e.g. before Plan shows other members' salaries.
   * Wrong PIN → 400 `{ errors: { pin } }`; counts toward the sign-in lockout.
   */
  verifyPin(pin: string, context?: HttpContext): Observable<void> {
    return this.http.post<void>(`${API_URL}/me/verify-pin`, { pin }, { context });
  }

  /** v17.5 (R80 AC1, design §40.1): what deleting my account will do — the sheet's words come from this. */
  deletePreview(): Observable<DeletePreview> {
    return this.http.get<DeletePreview>(`${API_URL}/me/delete-preview`, { context: skipErrorSnackbar() });
  }

  /**
   * v17.5 (R80 AC1): deletes my account for good. Wrong PIN → 400 `{ errors: { pin } }` (counts toward the lock).
   * Success: the server has already ended every session; this device forgets the account and its push copy.
   */
  deleteAccount(confirm: DeleteConfirm): Observable<void> {
    return this.http.post<void>(`${API_URL}/me/delete`, confirm, { context: skipErrorSnackbar() }).pipe(
      tap(() => {
        this.clear();
        clearAddSeveralDrafts();
        void this.push().forgetLocally();
      }),
    );
  }

  /**
   * v17.7 (R82 AC1, design §42.3): the whole group as one Excel file, confirmed with the PIN or a passkey answer. The
   * full response, so the caller can take the file name from Content-Disposition. The file is asked for as a Blob, so
   * an error body is a Blob too: it is read back into JSON here, and a wrong PIN still reaches `applyServerErrors` as
   * `{ errors: { pin } }` (counts toward the sign-in lock). 429 = 5 an hour.
   */
  exportData(confirm: DeleteConfirm): Observable<HttpResponse<Blob>> {
    return this.http
      .post(`${API_URL}/me/export`, { ...confirm, appVersion: APP_VERSION }, {
        responseType: 'blob',
        observe: 'response',
        context: skipErrorSnackbar(),
      })
      .pipe(
        catchError((err: unknown) => {
          if (!(err instanceof HttpErrorResponse) || !(err.error instanceof Blob)) return throwError(() => err);
          return from(err.error.text()).pipe(
            mergeMap((text) => {
              let body: unknown = null;
              try {
                body = JSON.parse(text);
              } catch {
                body = null;
              }
              return throwError(
                () =>
                  new HttpErrorResponse({
                    error: body,
                    headers: err.headers,
                    status: err.status,
                    statusText: err.statusText,
                    url: err.url ?? undefined,
                  }),
              );
            }),
          );
        }),
      );
  }

  /**
   * v17.6 (R81 AC7, design §41.5): someone with no group joins one (→ waiting for approval) or creates one (→ its
   * owner). Unknown code 404 `{ errors: { code } }`, code taken 409 `{ errors: { 'group.code' } }`. → the new state.
   */
  chooseGroup(choice: RegisterGroup): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/me/group`, choice, { context: skipErrorSnackbar() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /** v17.6 (R81 AC5, design §41.4): what leaving my group will do — the same plan as the delete preview. */
  leavePreview(): Observable<DeletePreview> {
    return this.http.get<DeletePreview>(`${API_URL}/me/leave-preview`, { context: skipErrorSnackbar() });
  }

  /**
   * v17.6 (R81 AC5): leaves my group and keeps the account (still signed in). `{}` for most people; the last member
   * confirms with the PIN or a passkey (wrong PIN → 400 `{ errors: { pin } }`, counted like sign-in).
   * Success → the new state: no group, `groupExit` set.
   */
  leaveGroup(confirm: DeleteConfirm | Record<string, never>): Observable<Me> {
    return this.http
      .post<Me>(`${API_URL}/me/leave`, confirm, { context: skipErrorSnackbar() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /**
   * v17.5 (R80 AC3, design §40.2): a pending joiner withdraws — the server deletes the request and the account and
   * ends the session; this device forgets it.
   */
  cancelJoinRequest(): Observable<Me | null> {
    // v17.6 (R81 AC7): someone who was in a group before keeps the account → 200 + the new state (no group yet);
    // a brand-new account is deleted → 204 (no body) and this device forgets it.
    return this.http.post<Me | null>(`${API_URL}/me/join-request/cancel`, null).pipe(
      tap((me) => {
        if (me) {
          this.state.set(me);
          return;
        }
        this.clear();
        void this.push().forgetLocally();
      }),
    );
  }

  /**
   * v17.5 (R80 AC4): moves the pending request to another group. Unknown code → 404, the same group → 409, both as
   * `{ errors: { code } }` (the sheet puts them on its field); 10 tries an hour → 429. Success → the new state.
   */
  changeJoinRequest(code: string): Observable<Me> {
    return this.http
      .put<Me>(`${API_URL}/me/join-request`, { code }, { context: skipErrorSnackbar() })
      .pipe(tap((me) => this.state.set(me)));
  }

  /**
   * R23 (design §14.2): only the member an expense belongs to may change it. The server enforces it (403);
   * this just hides the buttons. Takes anything with a `userId` so it doesn't depend on the Expense model.
   */
  isMine(item: { userId: string } | null | undefined): boolean {
    const me = this.userMe()?.user.id;
    return !!me && !!item && item.userId === me;
  }

  /**
   * R23 AC5 (v13.4, design §23.1): may I edit / delete it? Mine — or I'm the group owner and its member is no longer
   * active in the group (disabled, moved, account deleted). The server enforces the same rule.
   */
  canChange(item: { userId: string; user?: { active?: boolean } | null } | null | undefined): boolean {
    if (this.isMine(item)) return true;
    return !!item && this.isOwner() && isFormerPayer(item);
  }

  /** Why someone else's expense is locked (tooltip / read-only notice). */
  lockText(item: { user?: { name: string; active?: boolean } | null }): string {
    const name = item.user?.name ?? 'This member';
    return isFormerPayer(item) ? `Locked — ${name} is no longer active` : `Only ${name} can change this`;
  }

  /** Forget the account locally (after logout, or when the server says the session ended). */
  clear(): void {
    this.state.set(null);
    this.returnUrl = null;
    this.forgetOnDevice();
  }

  /** v18.3 (R90 AC3): the page someone wanted while signed out — a tapped notification, a shortcut, a link. Memory only. */
  private returnUrl: string | null = null;

  rememberUrl(url: string): void {
    this.returnUrl = url;
  }

  /** Where to go after signing in: the page wanted before (once, only for a member with a group), else `homeUrl`. */
  landingUrl(me: Me): string {
    if (mustAgree(me)) return homeUrl(me); // the page wanted waits until they have agreed
    const url = this.returnUrl;
    this.returnUrl = null;
    return (homeUrl(me) === '/dashboard' && url) || homeUrl(me);
  }

  /** What must not outlive the session on this device: unsaved, maybe private note text (R44); the pages' last shapes (R88); the sign-in mark (R113). */
  private forgetOnDevice(): void {
    clearNoteDrafts();
    clearShapes();
    clearSignedIn();
  }

  private fetchMe(): Observable<Me> {
    // Quiet: a 401 here just means "not signed in" — no snackbar, no redirect.
    const context = authFormContext();
    return this.http.get<Me>(`${API_URL}/auth/me`, { context });
  }
}
