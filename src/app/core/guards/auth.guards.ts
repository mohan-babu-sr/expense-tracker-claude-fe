import { inject } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { Me } from '../../shared/models';
import { maybeSignedIn } from '../../shared/utils/signed-in-mark';
import { AuthService, homeUrl, mustAgree } from '../services/auth.service';
import { InstallService } from '../services/install.service';

/**
 * Route guards (design §8.5, R13). Used as `canMatch` on lazy routes, so a signed-out visitor never even
 * downloads the dashboard's code; also fine as `canActivate`. Each one waits for the start-up "who am I?"
 * check, then lets the person in or sends them to where they belong (homeUrl).
 */
type Guard = () => Promise<boolean | UrlTree>;

/** inject() must run synchronously, before the first `await`. `comeBack`: signed out → this page again after signing in. */
function guard(allow: (me: Me | null) => boolean, comeBack = false): Guard {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const wanted = router.getCurrentNavigation()?.extractedUrl;
    await auth.ensureLoaded();
    // Server unreachable: we don't know who this is — don't redirect (the root component shows "Can't reach
    // the server"; the URL is kept for Try again). R16 AC4.
    if (auth.unreachable()) return false;
    const me = auth.me();
    const agreeFirst = mustAgree(me); // R91 AC5–AC6: every page waits for it
    if ((!me || agreeFirst) && comeBack && wanted) auth.rememberUrl(router.serializeUrl(wanted)); // R90 AC3: after signing in
    return (!agreeFirst && allow(me)) || router.parseUrl(homeUrl(me));
  };
}

/** Group pages: an approved member — of a group (v17.6: someone with no group goes to /no-group). */
export const memberGuard = guard((me) => me?.kind === 'user' && me.status === 'active' && !!me.group, true);

/** Settings: any signed-in account except one still waiting for approval or with no group (v17.6). */
export const signedInGuard = guard((me) => !!me && !(me.kind === 'user' && (me.status === 'pending' || !me.group)), true);

/** v17.6 (R81 AC7): the "no group yet" page — only for an active account without a group. */
export const noGroupGuard = guard((me) => me?.kind === 'user' && me.status === 'active' && !me.group);

/** "Waiting for approval" page. */
export const pendingGuard = guard((me) => me?.kind === 'user' && me.status === 'pending');

/** v18.4 (R91 AC5–AC6): "Before you start" / "Our terms have changed" — only while there is something to agree to. */
export const agreeGuard: Guard = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ensureLoaded();
  if (auth.unreachable()) return false;
  return mustAgree(auth.me()) || router.parseUrl(homeUrl(auth.me()));
};

/** Admin panel. */
export const adminGuard = guard((me) => me?.kind === 'admin');

/**
 * Admin pages other than the password page: blocked until the default password is changed (R13 AC5).
 * Used inside the admin module, so the admin check above has already passed.
 */
export const adminPasswordChangedGuard: Guard = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ensureLoaded();
  if (auth.unreachable()) return false;
  const me = auth.me();
  return !(me?.kind === 'admin' && me.mustChangePassword) || router.parseUrl('/admin/password');
};

/** Welcome / sign-in / register: only when signed out. */
export const guestGuard = guard((me) => !me);

/**
 * v21.0 (R113, design §72.2): the landing page, for signed-out visitors in a browser. False in the installed app: the router
 * goes on to the short Welcome page. Nobody signed in on this device → no waiting for the server; the page itself opens
 * Home if the answer says otherwise.
 */
export const landingGuard: Guard = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (inject(InstallService).isStandalone()) return false;
  const answered = auth.loaded() && !auth.unreachable();
  if (!answered && !maybeSignedIn()) return true;
  await auth.ensureLoaded();
  if (auth.unreachable()) return false;
  return !auth.me() || router.parseUrl(homeUrl(auth.me()));
};

/** What "/" opens: the landing page at once for a visitor in a browser, else Home (and its guard decides). */
export const startPage = (): string => (maybeSignedIn() || inject(InstallService).isStandalone() ? 'dashboard' : 'welcome');
