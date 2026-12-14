import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { RegisterGroup, RegisterInput } from '../../../shared/models';
import { RESEND_GAP_SECONDS } from '../../../shared/components/code-step/code-step';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { slowRequestFlag } from '../../../shared/utils/slow-request';
import {
  GROUP_CODE_PATTERN,
  PIN_PATTERN,
  emailAddress,
  indianMobile,
  normalizeMobile,
  notEasyPin,
  sameAs,
} from '../../../shared/utils/validators';

type GroupMode = 'create' | 'join';
type Step = 'details' | 'code';

/** Fields of step 1 the server may name in a 409 at step 2 (taken in the meantime) → back to step 1 to fix. */
const DETAIL_FIELDS = [
  'name',
  'mobile',
  'email',
  'pin',
  'group.name',
  'group.code',
];

/**
 * Create account (R13 AC2 + R61 AC4, design §27.5), two steps:
 * 1. details — name, mobile, email, PIN (twice) and a group (create one → owner, or join by code → wait for approval).
 *    The server checks everything, then emails a 6-digit code. No account exists yet.
 * 2. code — the shared CodeStep; the right code creates the account and signs in. "Change email" goes back to
 *    step 1 with everything still filled in.
 */
@Component({
  selector: 'app-register-page',
  standalone: false,
  templateUrl: './register-page.html',
  styleUrl: './register-page.scss',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(40)]],
    mobile: ['', [Validators.required, indianMobile]],
    email: ['', [Validators.required, emailAddress]],
    pin: [
      '',
      [Validators.required, Validators.pattern(PIN_PATTERN), notEasyPin],
    ],
    confirmPin: ['', [Validators.required, sameAs('pin')]],
    group: inject(FormBuilder).nonNullable.group({
      mode: ['create' as GroupMode],
      name: ['', [Validators.required, Validators.maxLength(40)]],
      code: ['', [Validators.required, Validators.pattern(GROUP_CODE_PATTERN)]],
    }),
  });
  protected readonly step = signal<Step>('details');
  protected readonly showPin = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly slowFlag = slowRequestFlag();
  protected readonly mode = signal<GroupMode>('create');

  /** Step 2 state: where the code went, when (for the resend countdown), and the server's message for the code. */
  protected readonly sentTo = signal('');
  protected readonly sentAt = signal(0);
  protected readonly codeError = signal<string | null>(null);

  private readonly emailInput =
    viewChild<ElementRef<HTMLInputElement>>('emailInput');

  constructor() {
    const destroyRef = inject(DestroyRef);
    const { pin, confirmPin, group } = this.form.controls;

    // Confirm PIN must re-check when the first PIN changes.
    pin.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => confirmPin.updateValueAndValidity());

    // "Join" needs only the code: disabling the group name takes it out of validation and the value.
    group.controls.mode.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((mode) => {
        this.mode.set(mode);
        if (mode === 'join') group.controls.name.disable();
        else group.controls.name.enable();
      });
  }

  private input(): RegisterInput {
    const v = this.form.getRawValue();
    const groupInput: RegisterGroup =
      v.group.mode === 'create'
        ? {
            mode: 'create',
            name: v.group.name.trim(),
            code: v.group.code.trim(),
          }
        : { mode: 'join', code: v.group.code.trim() };
    return {
      name: v.name.trim(),
      mobile: normalizeMobile(v.mobile),
      email: v.email.trim(),
      pin: v.pin,
      group: groupInput,
    };
  }

  /** Step 1 → the server checks everything and emails the code. */
  protected submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.sendCode(() => this.step.set('code'));
  }

  /** Step 2 "Resend code": the same request again (the server replaces the old code). */
  protected resend(): void {
    this.sendCode();
  }

  private sendCode(onSent?: () => void): void {
    this.submitting.set(true);
    this.formError.set(null);
    this.codeError.set(null);
    this.slowFlag.start();

    this.auth.registerStart(this.input()).subscribe({
      next: ({ email }) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        this.sentTo.set(email);
        this.sentAt.set(Date.now());
        onSent?.();
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        // "Wait a moment": a code went to this address less than a minute ago → it is still good, go and enter it.
        const retryAfter =
          err.status === 429 ? Number(err.error?.retryAfter) : NaN;
        if (retryAfter > 0) {
          this.sentTo.set(this.input().email.toLowerCase());
          this.sentAt.set(
            Date.now() - (RESEND_GAP_SECONDS - retryAfter) * 1000,
          );
          onSent?.();
          return;
        }
        if (this.step() === 'code' && this.hasDetailErrors(err)) this.back();
        if (!applyServerErrors(this.form, err))
          this.formError.set(errorMessage(err));
      },
    });
  }

  /** Step 2: the right code creates the account. */
  protected verify(code: string): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.formError.set(null);
    this.codeError.set(null);

    this.auth.registerVerify(this.sentTo(), code).subscribe({
      next: (me) => void this.router.navigateByUrl(homeUrl(me)), // dashboard (created) or pending page (joined)
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        const codeMessage: string | undefined = err.error?.errors?.code;
        if (codeMessage) {
          this.codeError.set(codeMessage);
        } else if (this.hasDetailErrors(err)) {
          // Number / email / group code taken since step 1 → fix it there.
          this.back();
          applyServerErrors(this.form, err);
        } else {
          this.formError.set(errorMessage(err));
        }
      },
    });
  }

  /** "Change email" → step 1 with everything kept; focus the email field. */
  protected back(): void {
    this.step.set('details');
    this.codeError.set(null);
    afterNextRender(() => this.emailInput()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private hasDetailErrors(err: HttpErrorResponse): boolean {
    return Object.keys(err.error?.errors ?? {}).some((field) =>
      DETAIL_FIELDS.includes(field),
    );
  }
}
