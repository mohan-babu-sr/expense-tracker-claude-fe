import { Injectable, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable, filter, of, tap } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { PasskeyService } from '../../core/services/passkey.service';
import { PinPromptData, PinPromptDialog } from '../components/pin-prompt-dialog/pin-prompt-dialog';

const SALARIES: PinPromptData = {
  title: 'Show salaries',
  message: 'Enter your sign-in PIN to see the salaries and their total.',
  confirmText: 'Show',
  passkeyMessage: 'Use your fingerprint / Face ID or your sign-in PIN to see the salaries and their total.',
};

/**
 * Salary privacy screen (R22, design §14.1). NOT `providedIn: 'root'`: Plan and the Year page (v25.0, R121 AC8) list it in their own
 * `providers`, so one instance lives exactly as long as the page. Plan's Month and Savings tabs share it (AC3: switching tabs
 * keeps the figures shown), and leaving the page destroys it, so every visit starts hidden again.
 */
@Injectable()
export class SalaryPrivacyService {
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly passkeys = inject(PasskeyService);
  private readonly revealedState = signal(false);

  /** True once the right PIN was entered on this visit. */
  readonly revealed = this.revealedState.asReadonly();
  /** v17.2 (R77 AC5): "Show with Face ID" only when this device can use my passkey (as the PIN window). */
  readonly hasPasskey = computed(() => this.passkeys.supported() && (this.auth.userMe()?.passkeyCount ?? 0) > 0);

  /** Eye button: shown → hide at once; hidden → ask for the PIN first. */
  toggle(): void {
    if (this.revealedState()) this.revealedState.set(false);
    else this.reveal().subscribe();
  }

  /** Asks unless already shown; emits once they are shown, nothing when cancelled. */
  reveal(words = SALARIES): Observable<boolean> {
    if (this.revealedState()) return of(true);
    return PinPromptDialog.open(this.dialog, words).pipe(
      filter(Boolean),
      tap(() => this.revealedState.set(true)),
    );
  }
}
