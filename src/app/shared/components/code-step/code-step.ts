import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, Validators } from '@angular/forms';

/** Seconds before "Resend code" works again (R61 AC2 — the server refuses earlier with 429). */
export const RESEND_GAP_SECONDS = 60;
const CODE_PATTERN = /^\d{6}$/;
let nextId = 0;

/**
 * "Enter the 6-digit code we emailed you" step (R61 AC2, AC4–AC5, AC7, AC11; design §27.5) — shared by Create account,
 * Forgot PIN and Settings → Email.
 *
 *   <app-code-step [sentTo]="email()" [sentAt]="sentAt()" [busy]="busy()" [error]="codeError()"
 *                  (codeSubmit)="verify($event)" (resend)="resend()" (back)="step.set('details')" />
 *
 * - v26.1 (R125 AC18): drawn as six boxes; `typed` tells how many are filled (Sign in's ring).
 * - One numeric field with `autocomplete="one-time-code"`: iOS offers the code from Mail above the keyboard. The
 *   user types the code (no link to open Safari), so the flow stays inside the installed app.
 * - `autoSubmit`: submits as soon as 6 digits are in (typed or autofilled). Off when the page projects more fields
 *   (Forgot PIN's new PIN) — the page then marks its own fields on `submitAttempt` and checks them again when
 *   `codeSubmit` fires.
 * - `sentAt` (ms timestamp of the last send) drives the "Resend in 0:42" countdown; the page sets it again after a
 *   resend (or from the server's `retryAfter` on a 429).
 * - `error`: the server's message for the code field (wrong / expired / used up) — shown under the field. Set it
 *   to null when sending a code, so the same message twice in a row ("That code isn't right") shows again.
 */
@Component({
  selector: 'app-code-step',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './code-step.html',
  styleUrl: './code-step.scss',
})
export class CodeStep {
  /** The address the code went to; null → "the email saved on your account" (Forgot PIN reveals nothing). */
  readonly sentTo = input<string | null>(null);
  /** Shown instead of "We sent a code to …" when the page must not reveal whether an account exists (R61, R63). */
  readonly genericText = input("If your account has an email saved, we've sent a 6-digit code to it.");
  readonly sentAt = input.required<number>();
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly autoSubmit = input(true);
  readonly submitLabel = input('Continue');
  readonly busyLabel = input('Checking…');
  readonly backLabel = input('Change email');
  /** v16.1 (R66 AC3): off when the page's own header has a Back button (Forgot PIN's step bar). */
  readonly showBack = input(true);

  readonly codeSubmit = output<string>();
  /** Every press of the submit button, valid code or not — a page with projected fields shows their errors too. */
  readonly submitAttempt = output<void>();
  readonly resend = output<void>();
  readonly back = output<void>();
  readonly typed = output<number>();

  protected readonly id = `code-step-${nextId++}`;
  protected readonly places = [0, 1, 2, 3, 4, 5] as const;
  protected readonly digits = signal('');
  /** The box the next digit goes to. */
  protected readonly now6 = computed(() => Math.min(5, this.digits().length));

  protected readonly code = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(CODE_PATTERN)],
  });
  private readonly input =
    viewChild.required<ElementRef<HTMLInputElement>>('codeInput');

  /** Ticks once a second while the countdown runs. */
  private readonly now = signal(Date.now());
  protected readonly secondsLeft = computed(() =>
    Math.max(
      0,
      Math.ceil(
        (this.sentAt() + RESEND_GAP_SECONDS * 1000 - this.now()) / 1000,
      ),
    ),
  );
  protected readonly countdown = computed(() => {
    const s = this.secondsLeft();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    destroyRef.onDestroy(() => clearInterval(timer));

    // Server message → onto the field (cleared again as soon as the user edits the code).
    effect(() => {
      const message = this.error();
      if (message) {
        this.code.setErrors({ server: message });
        this.code.markAsTouched();
      }
    });

    // Digits only (people paste "123 456" or "123-456" — so the input's maxlength is 12, not 6, or the browser
    // would cut the pasted text before the spaces are removed); then submit by itself once complete.
    this.code.valueChanges
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((value) => {
        const digits = value.replace(/\D/g, '').slice(0, 6);
        if (digits !== value) {
          this.code.setValue(digits, { emitEvent: false });
        }
        this.digits.set(digits);
        this.typed.emit(digits.length);
        if (this.autoSubmit() && CODE_PATTERN.test(digits) && !this.busy())
          this.codeSubmit.emit(digits);
      });

    afterNextRender(() => this.input().nativeElement.focus());
  }

  protected submit(): void {
    this.submitAttempt.emit();
    if (this.code.invalid) {
      this.code.markAsTouched();
      this.input().nativeElement.focus();
      return;
    }
    if (!this.busy()) this.codeSubmit.emit(this.code.value);
  }

  protected askAgain(): void {
    this.code.reset();
    this.resend.emit();
    this.input().nativeElement.focus();
  }
}
