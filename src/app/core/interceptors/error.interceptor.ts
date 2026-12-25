import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService, homeUrl } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { SKIP_AUTH_REDIRECT, SKIP_ERROR_SNACKBAR } from './http-context.tokens';

/** Turns any HTTP error into a short, user-friendly sentence. */
export function errorMessage(error: HttpErrorResponse): string {
  // Our API always answers `{ message, errors? }` (design §2). A Blob body (Excel export) has none.
  const serverMessage = typeof error.error?.message === 'string' ? error.error.message : null;
  // A 503 with a text comes from our API ("We can't send emails right now", R102 AC2); one from Render or Vercel has none.
  if (serverMessage && (error.status < 500 || error.status === 503)) return serverMessage;

  if (error.status === 0 && navigator.onLine === false) return "You're offline. Check your connection and try again.";
  if (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504) {
    // Render's free plan sleeps when idle; the first request after that can time out while it wakes.
    return 'Cannot reach the server — it may be waking up. Please try again in a moment.';
  }
  if (error.status >= 500) {
    return serverMessage ?? 'The server had a problem. Please try again in a moment.';
  }
  if (error.status === 404) return 'Not found. It may have been deleted.';
  return 'Something went wrong. Please try again.';
}

/** True while a NO_GROUP answer is being handled — the other requests of the same page then stay quiet. */
let handlingNoGroup = false;

function noLongerInGroup(auth: AuthService, router: Router, notification: NotificationService): void {
  // Already handling it, or the app already knows (it just left — the Leave sheet says so itself).
  if (handlingNoGroup || !auth.userMe()?.group) return;
  handlingNoGroup = true;
  const before = auth.userMe()?.group?.name ?? null;
  auth.refresh().subscribe({
    next: (me) => {
      const name = (me?.kind === 'user' ? me.groupExit?.groupName : null) ?? before;
      void router.navigateByUrl(homeUrl(me)).then(() => {
        handlingNoGroup = false;
        if (name) notification.success(`You're no longer in ${name}`);
      });
    },
    error: () => (handlingNoGroup = false),
  });
}

/**
 * Shows an error snackbar for every failed request (NFR2), then re-throws so the caller can
 * still react (e.g. map 400 `errors` onto form fields, re-enable a button).
 *
 * Sessions (R13, design §8.5):
 * - 401 → the session ended (signed out, PIN reset, disabled…) → forget the account, go to Welcome.
 * - 403 PENDING / ADMIN → the account can't open group data → go to its own home page.
 * - 403 MUST_CHANGE_PASSWORD → the admin still has the default password → password page (R13 AC5).
 * - v17.6 (R81 AC7, design §41.7) 403 NO_GROUP → removed while the app was open → re-read the account, go to
 *   "no group yet" with ONE message "You're no longer in <group>" (a page fires several requests at once).
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const notification = inject(NotificationService);
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);

      if (error.status === 401 && !req.context.get(SKIP_AUTH_REDIRECT)) {
        const member = auth.userMe();
        // Only the first 401 of a page: a second clear() would forget the page remembered here.
        if (auth.me()) auth.clear();
        // R90 AC3: the session ended → back to this page after signing in.
        if (member) auth.rememberUrl(router.serializeUrl(router.getCurrentNavigation()?.extractedUrl ?? router.parseUrl(router.url)));
        void router.navigateByUrl('/welcome');
      } else if (error.status === 403 && error.error?.code === 'PENDING') {
        void router.navigateByUrl('/pending');
      } else if (error.status === 403 && error.error?.code === 'ADMIN') {
        void router.navigateByUrl('/admin');
      } else if (error.status === 403 && error.error?.code === 'MUST_CHANGE_PASSWORD') {
        void router.navigateByUrl('/admin/password');
      } else if (error.status === 403 && error.error?.code === 'NO_GROUP') {
        noLongerInGroup(auth, router, notification);
        return throwError(() => error); // no "You are not in a group" snackbar on top
      }

      if (!req.context.get(SKIP_ERROR_SNACKBAR)) {
        notification.error(errorMessage(error));
      }
      return throwError(() => error);
    }),
  );
};
