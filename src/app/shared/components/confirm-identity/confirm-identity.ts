import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import { InstallService } from '../../../core/services/install.service';
import { AuthenticationOptions, PasskeyService } from '../../../core/services/passkey.service';

/** What a failed Face ID / fingerprint answer says (R80, design §40.3) — also when the server refuses the answer. */
export const PASSKEY_FAILED = "Didn't work — try again or use your PIN";

/**
 * "Is it really you?" before something big (v17.7, design §42.5) — taken out of Delete my account (R80) so Export my
 * data and Leave group's last-member case use the same block: **Use Face ID** where this account has a passkey and the
 * device can use it, "or enter your PIN", then the "Your PIN" field (the parent's control, so `applyServerErrors` can
 * put "PIN is incorrect" on it). The Face ID answer goes to the parent (`passkey`), which sends it with its request.
 * `display: contents`: its parts sit in the parent popup's own column and gaps.
 */
@Component({
  selector: 'app-confirm-identity',
  standalone: false,
  templateUrl: './confirm-identity.html',
  styleUrl: './confirm-identity.scss',
})
export class ConfirmIdentity {
  private readonly auth = inject(AuthService);
  private readonly passkeys = inject(PasskeyService);

  /** The parent form's PIN control (required + 4–6 digits). */
  readonly pin = input.required<FormControl<string>>();
  /** The parent is sending: no second tap. */
  readonly busy = input(false);
  /** The Face ID error line; the parent sets it when the server refuses the answer. */
  readonly error = model<string | null>(null);
  /** The device's answer to the 'verify' challenge, ready to send as `{ passkey }`. */
  readonly passkey = output<unknown>();

  protected readonly asking = signal(false);
  /** "Use Face ID" on an iPhone, the general words elsewhere (R26). */
  protected readonly passkeyLabel = inject(InstallService).isIos ? 'Use Face ID' : 'Use fingerprint / Face ID';
  protected readonly passkeyAvailable = computed(
    () => this.passkeys.supported() && (this.auth.userMe()?.passkeyCount ?? 0) > 0,
  );

  /** Runs straight from the tap: fresh options, then the device prompt (R27). */
  protected async usePasskey(): Promise<void> {
    if (this.busy() || this.asking()) return;
    this.asking.set(true);
    this.error.set(null);
    try {
      const options = await new Promise<AuthenticationOptions>((resolve, reject) =>
        this.passkeys.verifyOptions().subscribe({ next: resolve, error: reject }),
      );
      this.passkey.emit(await this.passkeys.answerOnDevice(options));
    } catch (err) {
      this.error.set(
        PasskeyService.isCancel(err) || !(err instanceof HttpErrorResponse) || err.status === 400
          ? PASSKEY_FAILED
          : errorMessage(err),
      );
    } finally {
      this.asking.set(false);
    }
  }
}
