import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { LEGAL } from '../../../core/legal';
import { AuthService } from '../../../core/services/auth.service';
import { DeleteAccountSheet } from '../../../shared/components/delete-account-sheet/delete-account-sheet';
import { EmailDialog } from '../../../shared/components/email-dialog/email-dialog';
import { CardPayments } from '../../../shared/components/card-payment-sheet/card-payment-sheet';
import { ringClosed } from '../ring-closed';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/**
 * `/agree` (v18.4 R91 AC5–AC6, design §51.2), shown before anything else:
 * - "Before you start": someone the admin added ticks what a sign-up ticks (R78 AC4), then may add an email;
 * - "Our terms have changed": what is new and from when, then Continue. Whoever doesn't agree can delete the account here.
 */
@Component({
  selector: 'app-agree-page',
  standalone: false,
  templateUrl: './agree-page.html',
  styleUrl: './agree-page.scss',
})
export class AgreePage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly payments = inject(CardPayments);

  /** Read once: after agreeing the account no longer says so, and the words must not change while the page leaves. */
  protected readonly firstTime = !!this.auth.userMe()?.user.mustAgree;
  protected readonly name = this.auth.userMe()?.user.name ?? '';
  /** The server lets only members and people without a group delete their account; a waiting request is cancelled instead. */
  protected readonly canDelete = this.auth.userMe()?.status === 'active';
  protected readonly changes = LEGAL.changes;
  protected readonly applies = LEGAL.applies;
  protected readonly tick = new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue });
  protected readonly tickMissing = signal(false);
  protected readonly saving = signal(false);
  /** v26.1: the ring closes with its tick. */
  protected readonly saved = signal(false);
  protected readonly error = signal<string | null>(null);

  protected agree(): void {
    this.tickMissing.set(this.firstTime && this.tick.invalid);
    if (this.tickMissing() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.auth.agree().subscribe({
      next: (me) => {
        this.saved.set(true);
        void ringClosed()
          .then(() => this.router.navigateByUrl(this.auth.landingUrl(me)))
          .then(() => {
          // R91 AC5: without an email they can't reset their PIN themselves. "Not now" is remembered (R61 AC8).
          if (me.kind === 'user' && EmailDialog.shouldOffer(me)) {
            EmailDialog.open(this.popups, { offer: true, userId: me.user.id }).subscribe();
          }
        });
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected deleteAccount(): void {
    DeleteAccountSheet.open(this.popups, this.payments).subscribe();
  }

  protected signOut(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/welcome'));
  }
}
