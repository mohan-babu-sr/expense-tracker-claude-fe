import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService, mustAgree } from '../../../core/services/auth.service';
import {
  AuthenticationOptions,
  OPTIONS_MAX_AGE_MS,
  PasskeyService,
} from '../../../core/services/passkey.service';
import { EmailDialog } from '../../../shared/components/email-dialog/email-dialog';
import { PasskeySetupDialog } from '../../../shared/components/passkey-setup-dialog/passkey-setup-dialog';
import { Me } from '../../../shared/models';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { slowRequestFlag } from '../../../shared/utils/slow-request';
import { emailAddress, indianMobile, normalizeMobile } from '../../../shared/utils/validators';
import { readText, writeText } from '../../../shared/utils/storage';
import { ringClosed } from '../ring-closed';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

type Method = 'mobile' | 'email';
const METHOD_KEY = 'signin.method';

/**
 * Sign in with mobile + PIN (R13 AC3). Wrong number / PIN, lockout (423) and "disabled" (403) are shown
 * in one message box above the form — the server deliberately doesn't say which part was wrong.
 *
 * v7 (R26 AC5–AC6, design §15.6): "Sign in with fingerprint / Face ID" above the form when the browser supports
 * passkeys — no mobile number needed. The PIN form stays exactly as it was. After a PIN sign-in on a supported
 * device without a passkey, a one-time offer to set one up.
 *
 * v15.0 (R61 AC8): otherwise (or after a fingerprint sign-in), a one-time "Add an email" for accounts without one.
 *
 * v16.1 (R66 AC4, design §31.8): switch first, then the form, then "or" and the Face ID / fingerprint button.
 *
 * v26.1 (R125, design §82.5): the ring fills with the PIN's digits and closes with a tick; a wrong PIN shakes.
 *
 * v15.2 (R63, design §29.2): a Mobile | Email switch. Email = a 6-digit code instead of the PIN (CodeStep); the PIN,
 * its lock and other devices are untouched. The choice is remembered on this device.
 */
@Component({
  selector: 'app-sign-in-page',
  standalone: false,
  templateUrl: './sign-in-page.html',
  styleUrl: './sign-in-page.scss',
})
export class SignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly popups = inject(ResponsiveDialogService);
  protected readonly passkeys = inject(PasskeyService);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    mobile: ['', [Validators.required, indianMobile]],
    pin: ['', [Validators.required]],
  });
  protected readonly showPin = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly slowFlag = slowRequestFlag();

  // ---- email code sign-in (R63) ----
  protected readonly method = signal<Method>(readText(METHOD_KEY) === 'email' ? 'email' : 'mobile');
  protected readonly emailForm = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, emailAddress]],
  });
  protected readonly emailStep = signal<'email' | 'code'>('email');
  protected readonly sentAt = signal(0);
  protected readonly codeError = signal<string | null>(null);

  // ---- passkey sign-in (R26 AC5) ----
  protected readonly passkeyBusy = signal(false);
  protected readonly passkeyError = signal<string | null>(null);
  /** Fetched before the tap so the device prompt starts straight from it (iPhone rule, design §15.5). */
  private options: AuthenticationOptions | null = null;
  private optionsAt = 0;

  // ---- v26.1 (R125 AC12–AC13, design §82.5): the ring ----
  private readonly pin = toSignal(this.form.controls.pin.valueChanges, { initialValue: '' });
  protected readonly codeDigits = signal(0);
  protected readonly fill = computed(() => {
    if (this.passkeyBusy()) return 0.5;
    if (this.method() === 'mobile') return (this.pin() ?? '').length / 4;
    return this.emailStep() === 'code' ? this.codeDigits() / 6 : 0;
  });
  protected readonly closing = signal(false);
  /** The PIN field shakes once. */
  protected readonly wrong = signal(false);
  private readonly pinInput = viewChild<ElementRef<HTMLInputElement>>('pinInput');

  constructor() {
    // `supported` is known a moment after start-up → prefetch as soon as it is true, and keep them fresh.
    effect(() => {
      if (this.passkeys.supported()) this.prefetch();
    });
    const timer = setInterval(() => {
      if (this.passkeys.supported() && !this.passkeyBusy()) this.prefetch();
    }, OPTIONS_MAX_AGE_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private prefetch(): void {
    this.passkeys.loginOptions().subscribe({
      next: (options) => {
        this.options = options;
        this.optionsAt = Date.now();
      },
      error: () => (this.options = null), // server asleep etc. — the tap fetches again
    });
  }

  protected async passkeySignIn(): Promise<void> {
    if (this.passkeyBusy()) return;
    this.passkeyBusy.set(true);
    this.passkeyError.set(null);
    this.formError.set(null);
    try {
      let options = this.options;
      if (!options || Date.now() - this.optionsAt > OPTIONS_MAX_AGE_MS) {
        // Not prefetched (server was waking up) → fetch now. Most browsers still allow the prompt.
        options = await new Promise<AuthenticationOptions>((resolve, reject) =>
          this.passkeys.loginOptions().subscribe({ next: resolve, error: reject }),
        );
      }
      this.options = null; // a challenge is single use
      const me = await this.passkeys.signInOnDevice(options);
      void this.enter(me).then(() => this.offerEmail(me)); // no PIN known → it asks
    } catch (err) {
      this.passkeyBusy.set(false);
      this.prefetch();
      if (PasskeyService.isCancel(err)) return; // closed the prompt — stay here, no error (R26 AC5)
      this.passkeyError.set(
        err instanceof HttpErrorResponse
          ? errorMessage(err)
          : "Couldn't use Face ID / fingerprint here. Please use your PIN or an email code.",
      );
    }
  }

  protected setMethod(method: Method): void {
    this.method.set(method);
    writeText(METHOD_KEY, method);
    this.formError.set(null);
  }

  /** R63 AC2 step 1 (also "Resend code"): always the same answer, so the next step shows a neutral sentence. */
  protected sendEmailCode(): void {
    if (this.emailForm.invalid || this.submitting()) {
      this.emailForm.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.formError.set(null);
    this.codeError.set(null);
    this.passkeyError.set(null);
    this.slowFlag.start();
    this.auth.signInEmailStart(this.emailForm.controls.email.value.trim()).subscribe({
      next: () => {
        this.slowFlag.stop();
        this.submitting.set(false);
        this.sentAt.set(Date.now());
        this.emailStep.set('code');
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        if (!applyServerErrors(this.emailForm, err)) this.formError.set(errorMessage(err));
      },
    });
  }

  /** R63 AC2 step 2: the right code → signed in; then the fingerprint offer asks for the PIN itself. */
  protected verifyEmailCode(code: string): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.codeError.set(null);
    this.auth.signInEmailVerify(this.emailForm.controls.email.value.trim(), code).subscribe({
      next: (me) => void this.enter(me).then(() => this.offerPasskey(me)),
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        this.codeError.set(err.error?.errors?.code ?? errorMessage(err));
      },
    });
  }

  protected backToEmail(): void {
    this.codeDigits.set(0);
    this.emailStep.set('email');
    this.codeError.set(null);
  }

  protected submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    const { mobile, pin } = this.form.getRawValue();
    this.submitting.set(true);
    this.formError.set(null);
    this.passkeyError.set(null);
    this.slowFlag.start();

    this.auth.login(normalizeMobile(mobile), pin).subscribe({
      next: (me) => {
        this.slowFlag.stop();
        void this.enter(me).then(() => this.offerPasskey(me, pin));
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        if (!applyServerErrors(this.form, err)) this.formError.set(errorMessage(err));
        this.form.controls.pin.reset(); // never leave a wrong PIN in the field
        if (err.status !== 401) return;
        this.wrong.set(true);
        this.pinInput()?.nativeElement.focus();
      },
    });
  }

  /** The ring closes with its tick, then the first page (AC13). */
  private async enter(me: Me): Promise<void> {
    this.closing.set(true);
    await ringClosed();
    await this.router.navigateByUrl(this.auth.landingUrl(me));
  }

  /**
   * R26 AC6: one-time "Sign in faster next time?" after a PIN or email-code sign-in. A just-typed PIN goes to the
   * dialog in memory so it doesn't ask again (dropped when the dialog closes); after an email code it asks for it.
   */
  private offerPasskey(me: Me, pin?: string): void {
    if (me.kind !== 'user' || mustAgree(me)) return; // R91 AC5: agree first; that page offers the email itself
    if (!this.passkeys.shouldOffer(me)) {
      this.offerEmail(me, pin); // R61 AC8: at most one offer per sign-in — fingerprint first
      return;
    }
    PasskeySetupDialog.open(this.dialog, { pin, offer: true, userId: me.user.id }).subscribe();
  }

  /** R61 AC8: one-time "Add an email" for accounts without one. The PIN (if just typed) stays in memory only. */
  private offerEmail(me: Me, pin?: string): void {
    if (me.kind !== 'user' || mustAgree(me) || !EmailDialog.shouldOffer(me)) return;
    EmailDialog.open(this.popups, { pin, offer: true, userId: me.user.id }).subscribe();
  }
}
