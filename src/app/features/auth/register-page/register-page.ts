import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  computed,
  ElementRef,
  afterNextRender,
  inject,
  Injector,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { FormBuilder, Validators } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { LEGAL } from '../../../core/legal';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { InviteService } from '../../../core/services/invite.service';
import { RegisterInput } from '../../../shared/models';
import { GroupMode, groupChoiceForm, groupChoiceValue } from '../group-choice/group-choice';
import { RESEND_GAP_SECONDS } from '../../../shared/components/code-step/code-step';
import { applyServerErrors } from '../../../shared/utils/server-errors';
import { slowRequestFlag } from '../../../shared/utils/slow-request';
import { markFirstRun } from '../../../shared/utils/first-run';
import { ringClosed } from '../ring-closed';
import { TouchedErrorStateMatcher } from '../touched-error-matcher';
import {
  PIN_PATTERN,
  emailAddress,
  isEasyPin,
  indianMobile,
  normalizeMobile,
  notEasyPin,
  sameAs,
} from '../../../shared/utils/validators';

type DetailStep = 'you' | 'pin' | 'group';
type Step = DetailStep | 'code' | 'done';

/** v16.1 (R66 AC2): the form's fields per step, in step order (server error names use these paths too). */
const STEP_FIELDS: Record<DetailStep, readonly string[]> = {
  you: ['name', 'mobile', 'email', 'consent'],
  pin: ['pin', 'confirmPin'],
  group: ['group.name', 'group.code'],
};
const DETAIL_STEPS: readonly DetailStep[] = ['you', 'pin', 'group'];

/**
 * Create account (R13 AC2 + R61 AC4, design §27.5; v16.1 R66 AC2, design §31.8). One form, shown in steps:
 * 1. you — name, mobile, email, the 16+ tick (R78 AC4);  2. pin — PIN twice, with live rule ticks;  3. group — create one (→ owner) or join
 *    by code (→ wait for approval). Each Continue checks only that step's fields; Back keeps everything.
 *    Step 3's Continue sends it all: the server checks everything, then emails a 6-digit code. No account exists yet.
 * 4. code — the shared CodeStep; the right code creates the account and signs in. "Change email" goes back to
 *    step 1 with everything still filled in.
 * v26.1 (R125, design §82.6): the steps slide, a member card fills in, and a new group ends with its code to share.
 * A server error on a field (number / email / group code taken) → the step holding that field, error on it.
 */
@Component({
  selector: 'app-register-page',
  standalone: false,
  templateUrl: './register-page.html',
  styleUrl: './register-page.scss',
  providers: [{ provide: ErrorStateMatcher, useClass: TouchedErrorStateMatcher }],
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(40)]],
    mobile: ['', [Validators.required, indianMobile]],
    email: ['', [Validators.required, emailAddress]],
    /** v17.3 (R78 AC4): "I am 16 or older and agree…" — sent as `consentVersion: LEGAL.version`. */
    consent: [false, Validators.requiredTrue],
    pin: [
      '',
      [Validators.required, Validators.pattern(PIN_PATTERN), notEasyPin],
    ],
    confirmPin: ['', [Validators.required, sameAs('pin')]],
    group: groupChoiceForm(), // v17.6: shared with the "no group yet" page (group-choice)
  });
  protected readonly step = signal<Step>('you');
  /** 1–3 for the frame's step bar, 4 = "Last step" (the email code), 0 = done. */
  protected readonly stepNo = computed(() => (this.step() === 'code' ? 4 : DETAIL_STEPS.indexOf(this.step() as DetailStep) + 1));
  /** v26.1 (R125 AC15): which way the next step slides in; the first one doesn't. */
  protected readonly goesBack = signal(false);
  protected readonly moved = signal(false);
  /** v26.1 (design §82.6): somebody who asked to join: the ring closes, then the waiting page. */
  protected readonly joined = signal(false);
  protected readonly invite = inject(InviteService);
  protected readonly stepWords = ['You', 'PIN', 'Group'] as const;
  protected readonly showPin = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly slowFlag = slowRequestFlag();
  protected readonly mode = signal<GroupMode>('create');

  /** Step 2 state: where the code went, when (for the resend countdown), and the server's message for the code. */
  protected readonly sentTo = signal('');
  protected readonly sentAt = signal(0);
  protected readonly codeError = signal<string | null>(null);

  /** v26.1 (R125 AC16): what the member card shows. */
  protected readonly typed = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { requireSync: true },
  );
  protected readonly cardMobile = computed(() => normalizeMobile(this.typed().mobile));
  protected readonly pinsSame = computed(() => this.pinLengthOk() && this.typed().pin === this.typed().confirmPin);
  protected readonly firstName = computed(() => this.typed().name.trim().split(/\s+/)[0]);

  private readonly emailInput =
    viewChild<ElementRef<HTMLInputElement>>('emailInput');

  /** Live ticks on the PIN step (R66 AC2): the same rules as the validators, shown before Continue. */
  private readonly pinValue = toSignal(this.form.controls.pin.valueChanges, { initialValue: '' });
  protected readonly pinLengthOk = computed(() => PIN_PATTERN.test(this.pinValue()));
  protected readonly pinNotEasy = computed(() => this.pinLengthOk() && !isEasyPin(this.pinValue()));

  /** "Tick the box to continue" — after Continue (or leaving the box) without the tick, like the fields' errors. */
  private readonly consentState = toSignal(this.form.controls.consent.events, { initialValue: null });
  protected readonly consentError = computed(() => {
    this.consentState();
    const c = this.form.controls.consent;
    return c.touched && c.invalid;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const { pin, confirmPin, group } = this.form.controls;

    // Confirm PIN must re-check when the first PIN changes.
    pin.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe(() => confirmPin.updateValueAndValidity());

    // The submit words follow the choice ("Join" also disables the name — in GroupChoice).
    group.controls.mode.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe((mode) => this.mode.set(mode));
  }

  private input(): RegisterInput {
    const v = this.form.getRawValue();
    return {
      name: v.name.trim(),
      mobile: normalizeMobile(v.mobile),
      email: v.email.trim(),
      pin: v.pin,
      group: groupChoiceValue(this.form.controls.group),
      consentVersion: LEGAL.version,
    };
  }

  /** Continue on step 1–3: check this step's fields; step 3 → the server checks everything and emails the code. */
  protected submit(): void {
    const step = this.step();
    if (step === 'code' || step === 'done' || this.submitting()) return;
    const controls = STEP_FIELDS[step].map((path) => this.form.get(path)!);
    if (controls.some((c) => c.invalid)) {
      controls.forEach((c) => c.markAsTouched());
      return;
    }
    this.formError.set(null);
    if (step === 'group') this.sendCode(() => this.go('code'));
    else this.go(DETAIL_STEPS[DETAIL_STEPS.indexOf(step) + 1]);
  }

  private go(step: Step): void {
    const all: readonly Step[] = [...DETAIL_STEPS, 'code', 'done'];
    this.goesBack.set(all.indexOf(step) < all.indexOf(this.step()));
    this.moved.set(true);
    this.step.set(step);
  }

  /** The frame's Back: the step before (step 1 → Welcome). Everything typed stays. */
  protected stepBack(): void {
    const i = this.stepNo() - 1;
    if (this.submitting()) return;
    this.formError.set(null);
    this.codeError.set(null);
    if (i <= 0) void this.router.navigateByUrl('/welcome');
    else this.go(DETAIL_STEPS[i - 1]);
  }

  /** Step 2 "Resend code": the same request again (the server replaces the old code). */
  protected resend(): void {
    this.sendCode();
  }

  /** Belongs to the code sent last (R106 AC1). Memory only: a reload starts the sign-up over anyway. */
  private token = '';

  private sendCode(onSent?: () => void): void {
    this.submitting.set(true);
    this.formError.set(null);
    this.codeError.set(null);
    this.slowFlag.start();

    this.auth.registerStart(this.input()).subscribe({
      next: ({ email, signUpToken }) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        this.token = signUpToken;
        this.sentTo.set(email);
        this.sentAt.set(Date.now());
        onSent?.();
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        // "Wait a moment": a code went to this address less than a minute ago → if this page asked for it (R106 AC1), it is
        // still good: go and enter it.
        const retryAfter =
          err.status === 429 ? Number(err.error?.retryAfter) : NaN;
        if (retryAfter > 0 && this.token && this.sentTo() === this.input().email.toLowerCase()) {
          this.sentAt.set(
            Date.now() - (RESEND_GAP_SECONDS - retryAfter) * 1000,
          );
          onSent?.();
          return;
        }
        this.showServerErrors(err, true);
      },
    });
  }

  /** Step 2: the right code creates the account. */
  protected verify(code: string): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.formError.set(null);
    this.codeError.set(null);

    this.auth.registerVerify(this.sentTo(), code, this.token).subscribe({
      next: (me) => {
        // R67 AC1: a new group → Home shows "How a month works" once. Joiners wait for approval instead.
        if (this.mode() === 'create' && me.kind === 'user') {
          markFirstRun(me.user.id);
          this.go('done'); // v26.1 (R125 AC19): the code to share, then Open Home. Closed here: the next start opens Home.
          return;
        }
        this.joined.set(true);
        void ringClosed().then(() => this.router.navigateByUrl(homeUrl(me))); // the pending page
      },
      error: (err: HttpErrorResponse) => {
        this.submitting.set(false);
        const codeMessage: string | undefined = err.error?.errors?.code;
        if (codeMessage) {
          this.codeError.set(codeMessage);
        } else {
          // Number / email / group code taken since it was checked → fix it on its step.
          this.showServerErrors(err, false);
        }
      },
    });
  }

  /** "Change email" → step 1 with everything kept; focus the email field. */
  protected back(): void {
    this.go('you');
    this.codeError.set(null);
    afterNextRender(() => this.emailInput()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /**
   * The server named a field → show the first step holding one, with the message on the field; otherwise the message
   * above the form. A field that appears again re-checks itself (which drops a server error), so on a step change the
   * errors are put on after that step is drawn.
   * `anyMessage`: false = only field errors count (an unnamed error at the code step is the code step's business).
   */
  private showServerErrors(err: HttpErrorResponse, anyMessage: boolean): void {
    const fields = Object.keys(err.error?.errors ?? {});
    const target = DETAIL_STEPS.find((s) => STEP_FIELDS[s].some((f) => fields.includes(f)));
    const apply = () => {
      if (!applyServerErrors(this.form, err) && (anyMessage || !target)) this.formError.set(errorMessage(err));
    };
    if (target && target !== this.step()) {
      this.go(target);
      this.codeError.set(null);
      afterNextRender(apply, { injector: this.injector });
    } else {
      apply();
    }
  }
}
