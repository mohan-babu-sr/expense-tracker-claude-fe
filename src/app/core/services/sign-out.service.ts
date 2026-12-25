import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { filter, of, switchMap } from 'rxjs';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { hasAddSeveralDraft } from '../../shared/utils/add-several-drafts';
import { AuthService } from './auth.service';

/** The Sign out button of More and Settings: asks first only when unsaved rows of Add several would be lost (R106 AC4). */
@Injectable({ providedIn: 'root' })
export class SignOutService {
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  signOut(): void {
    const me = this.auth.userMe()?.user.id;
    const sure = me && hasAddSeveralDraft(me)
      ? ConfirmDialog.open(this.dialog, { title: 'Sign out?', message: 'Your unsaved rows in Add several will be deleted.', confirmText: 'Sign out', icon: 'logout' })
      : of(true);
    sure
      .pipe(filter(Boolean), switchMap(() => this.auth.logout()))
      .subscribe(() => void this.router.navigateByUrl('/welcome'));
  }
}
