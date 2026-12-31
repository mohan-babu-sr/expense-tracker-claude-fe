import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { LEGAL } from '../../../core/legal';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { ringClosed } from '../ring-closed';
import { slowRequestFlag } from '../../../shared/utils/slow-request';
import { PIN_PATTERN, mobileOrEmail, notEasyPin, sameAs } from '../../../shared/utils/validators';

type Step = 'account' | 'code' | 'pin';
const STEPS: readonly Step[] = ['account', 'code', 'pin'];

/**
 * Forgot PIN (R61 AC5–AC6, design §27.5; v16.1 R66 AC3, design §31.8), three steps:
 * 1. "Mobile number or email" → Send code. The server answers the same whether or not the account exists or has an
 *    email, so this page never says whether a code was really sent.
 * 2. The shared CodeStep → Continue (only the 6-digit shape is checked here; there is no "check the code" call).
 * 3. The new PIN (twice) → the one reset call: the PIN is changed, every other device signed out, and this one
 *    signed in. A wrong / expired code is found only now → back to step 2 with the server's message; the new PIN
 *    stays typed.
 * Accounts without an email can't use this: the page points them to their group owner or the admin.
 */
@Component({
  selector: 'app-forgot-pin-page',
  standalone: false,
  templateUrl: './forgot-pin-page.html',
  styleUrl: './forgot-pin-page.scss',
})
export class ForgotPinPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotificationService);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** R80 AC5: the no-email line's mailto (one place for it: core/legal.ts). */
  protected readonly supportEmail = LEGAL.email;

  protected readonly accountForm = this.fb.group({
    // Prefilled with the mobile number typed on Sign in (router state, not the URL).
    account: [String((history.state as { account?: unknown } | null)?.account ?? ''), [Validators.required, mobileOrEmail]],
  });
  protected readonly pinForm = this.fb.group({
    newPin: ['', [Validators.required, Validators.pattern(PIN_PATTERN), notEasyPin]],
    confirmPin: ['', [Validators.required, sameAs('newPin')]],
  });

  protected readonly step = signal<Step>('account');
  protected readonly stepNo = computed(() => STEPS.indexOf(this.step()) + 1);
  protected readonly stepWords = ['Account', 'Code', 'New PIN'] as const;
  /** The code from step 2, sent with the new PIN at step 3. */
  private code = '';
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly codeError = signal<string | null>(null);
  protected readonly sentAt = signal(0);
  protected readonly showPin = signal(false);
  protected readonly slowFlag = slowRequestFlag();

  /** v26.1 (R125 AC12–AC13): the ring fills with the code, then with the new PIN, and closes with a tick. */
  protected readonly codeDigits = signal(0);
  private readonly newPin = toSignal(this.pinForm.controls.newPin.valueChanges, { initialValue: '' });
  protected readonly fill = computed(() => (this.step() === 'code' ? this.codeDigits() / 6 : this.step() === 'pin' ? this.newPin().length / 4 : 0));
  protected readonly closing = signal(false);

  constructor() {
    const { newPin, confirmPin } = this.pinForm.controls;
    newPin.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => confirmPin.updateValueAndValidity());
  }

  private account(): string {
    return this.accountForm.controls.account.value.trim();
  }

  /** Step 1 → ask for a code (also "Resend code" on step 2). */
  protected sendCode(): void {
    if (this.accountForm.invalid || this.busy()) {
      this.accountForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.formError.set(null);
    this.codeError.set(null);
    this.slowFlag.start();
    this.auth.forgotPin(this.account()).subscribe({
      next: () => {
        this.slowFlag.stop();
        this.busy.set(false);
        this.sentAt.set(Date.now());
        this.step.set('code');
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.busy.set(false);
        if (!applyServerErrors(this.accountForm, err)) this.formError.set(errorMessage(err));
      },
    });
  }

  /** Step 2 → 3: keep the code for the reset call. */
  protected codeEntered(code: string): void {
    this.code = code;
    this.codeError.set(null);
    this.formError.set(null);
    this.step.set('pin');
  }

  /** Step 3: the new PIN + the code from step 2 — the one reset call. */
  protected reset(): void {
    if (this.pinForm.invalid) {
      this.pinForm.markAllAsTouched();
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.formError.set(null);
    this.codeError.set(null);
    this.auth.resetPin(this.account(), this.code, this.pinForm.controls.newPin.value).subscribe({
      next: (me) => {
        this.closing.set(true);
        void ringClosed()
          .then(() => this.router.navigateByUrl(this.auth.landingUrl(me)))
          .then(() => this.notify.success('PIN changed. Your other devices were signed out.'));
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        const codeMessage: string | undefined = err.error?.errors?.code;
        if (codeMessage) {
          this.codeError.set(codeMessage);
          this.step.set('code');
        } else if (!applyServerErrors(this.pinForm, err)) this.formError.set(errorMessage(err));
      },
    });
  }

  /** The frame's Back: the step before (step 1 → Sign in). */
  protected stepBack(): void {
    const i = STEPS.indexOf(this.step());
    this.formError.set(null);
    if (i === 0) void this.router.navigateByUrl('/sign-in');
    else this.step.set(STEPS[i - 1]);
    if (this.step() === 'account') this.codeError.set(null);
  }
}
