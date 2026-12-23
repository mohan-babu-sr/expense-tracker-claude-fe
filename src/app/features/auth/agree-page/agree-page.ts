import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { LEGAL } from '../../../core/legal';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { DeleteAccountSheet } from '../../../shared/components/delete-account-sheet/delete-account-sheet';
import { EmailDialog } from '../../../shared/components/email-dialog/email-dialog';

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
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);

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
  protected readonly error = signal<string | null>(null);

  protected agree(): void {
    this.tickMissing.set(this.firstTime && this.tick.invalid);
    if (this.tickMissing() || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.auth.agree().subscribe({
      next: (me) =>
        void this.router.navigateByUrl(this.auth.landingUrl(me)).then(() => {
          // R91 AC5: without an email they can't reset their PIN themselves. "Not now" is remembered (R61 AC8).
          if (me.kind === 'user' && EmailDialog.shouldOffer(me)) {
            EmailDialog.open(this.dialog, { offer: true, userId: me.user.id }).subscribe();
          }
        }),
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected deleteAccount(): void {
    DeleteAccountSheet.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }

  protected signOut(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/welcome'));
  }
}
