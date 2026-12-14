import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { slowRequestFlag } from '../../../shared/utils/slow-request';
import { PIN_PATTERN, mobileOrEmail, notEasyPin, sameAs } from '../../../shared/utils/validators';

type Step = 'account' | 'reset';

/**
 * Forgot PIN (R61 AC5–AC6, design §27.5), two steps:
 * 1. "Mobile number or email" → Send code. The server answers the same whether or not the account exists or has an
 *    email, so this page never says whether a code was really sent.
 * 2. The shared CodeStep with the new PIN (twice) projected into it → the PIN is changed, every other device signed
 *    out, and this one signed in.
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

  protected readonly accountForm = this.fb.group({
    // Prefilled with the mobile number typed on Sign in (router state, not the URL).
    account: [String((history.state as { account?: unknown } | null)?.account ?? ''), [Validators.required, mobileOrEmail]],
  });
  protected readonly pinForm = this.fb.group({
    newPin: ['', [Validators.required, Validators.pattern(PIN_PATTERN), notEasyPin]],
    confirmPin: ['', [Validators.required, sameAs('newPin')]],
  });

  protected readonly step = signal<Step>('account');
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly codeError = signal<string | null>(null);
  protected readonly sentAt = signal(0);
  protected readonly showPin = signal(false);
  protected readonly slowFlag = slowRequestFlag();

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
        this.step.set('reset');
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.busy.set(false);
        if (!applyServerErrors(this.accountForm, err)) this.formError.set(errorMessage(err));
      },
    });
  }

  /** Step 2: code (from CodeStep) + the new PIN. */
  protected reset(code: string): void {
    if (this.pinForm.invalid) {
      this.pinForm.markAllAsTouched();
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.formError.set(null);
    this.codeError.set(null);
    this.auth.resetPin(this.account(), code, this.pinForm.controls.newPin.value).subscribe({
      next: (me) => {
        this.notify.success('PIN changed. Your other devices were signed out.');
        void this.router.navigateByUrl(homeUrl(me));
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        const codeMessage: string | undefined = err.error?.errors?.code;
        if (codeMessage) this.codeError.set(codeMessage);
        else if (!applyServerErrors(this.pinForm, err)) this.formError.set(errorMessage(err));
      },
    });
  }

  protected back(): void {
    this.step.set('account');
    this.codeError.set(null);
  }
}
