import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { filter } from 'rxjs';
import { supportMailto } from '../../../core/legal';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { ChangeCodeSheet } from '../change-code-sheet/change-code-sheet';
import { ringClosed } from '../ring-closed';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/**
 * "Waiting for approval" (R13 AC2; v16.1 R66 AC5 — the three steps and who approves): shown to someone who asked to
 * join a group until a member of the group (or the admin) approves them. "Check again" re-reads the account:
 * approved → dashboard; rejected → account gone → Welcome.
 * v17.5 (R80 AC3–AC4, design §40.4): "Change group code" moves the request to another group (the words above follow
 * the new state); "Cancel request" asks first, then deletes the request and the account → Welcome.
 * v17.6 (R81 AC7, design §41.7): for someone who was in a group before, it only withdraws the request → /no-group.
 */
@Component({
  selector: 'app-pending-page',
  standalone: false,
  templateUrl: './pending-page.html',
  styleUrl: './pending-page.scss',
})
export class PendingPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly popups = inject(ResponsiveDialogService);

  protected readonly me = this.auth.userMe;
  protected readonly checking = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly approved = signal(false);
  /** v17.7 (R82 AC6, design §42.8): when nobody in the group approves. */
  protected readonly writeToUs = supportMailto('ExpenseTracker — join request');

  protected checkAgain(): void {
    this.checking.set(true);
    this.auth.refresh().subscribe({
      next: (me) => {
        this.checking.set(false);
        if (!me) {
          this.notification.error('Your request to join was not approved.');
        } else if (me.kind === 'user' && me.status === 'pending') {
          this.notification.success('Still waiting for approval.');
          return;
        } else {
          // v26.1 (R125, design §82.4): in. The ring closes with its tick first.
          this.approved.set(true);
          void ringClosed().then(() => this.router.navigateByUrl(homeUrl(me)));
          return;
        }
        void this.router.navigateByUrl(homeUrl(me));
      },
      error: () => this.checking.set(false),
    });
  }

  protected changeCode(): void {
    ChangeCodeSheet.open(this.popups);
  }

  /** v17.6 (R81 AC7): someone who was in a group before keeps the account when the request ends. */
  private readonly exMember = computed(() => !!this.me()?.groupExit);

  protected cancelRequest(): void {
    ConfirmDialog.open(this.dialog, {
      title: 'Cancel your request?',
      message: this.exMember()
        ? 'Your request is withdrawn. You can join or create another group.'
        : 'Your request and account are deleted. You can create a new account any time.',
      confirmText: 'Cancel request',
      cancelText: 'Keep my request',
      icon: 'person_remove',
    })
      .pipe(filter(Boolean))
      .subscribe(() => {
        this.cancelling.set(true);
        this.auth.cancelJoinRequest().subscribe({
          // A new account is gone → Welcome; an ex-member is back to "no group yet" (homeUrl).
          next: (me) =>
            void this.router
              .navigateByUrl(homeUrl(me))
              .then(() => this.notification.success('Your request is cancelled')),
          error: (err: HttpErrorResponse) => {
            this.cancelling.set(false);
            // The global snackbar has said what went wrong; 409 = approved meanwhile → re-read and go on.
            if (err.status === 409) this.checkAgain();
          },
        });
      });
  }

  protected signOut(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/welcome'));
  }
}
