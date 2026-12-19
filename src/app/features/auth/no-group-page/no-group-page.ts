import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { ErrorStateMatcher } from '@angular/material/core';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { supportMailto } from '../../../core/legal';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { DeleteAccountSheet } from '../../../shared/components/delete-account-sheet/delete-account-sheet';
import { markFirstRun } from '../../../shared/utils/first-run';
import { groupChoiceForm, groupChoiceValue } from '../group-choice/group-choice';
import { TouchedErrorStateMatcher } from '../touched-error-matcher';

/**
 * "You're not in a group" (v17.6 R81 AC7, design §41.7): where someone lands after leaving or being removed. Says why
 * (the `groupExit` line), that what they entered stays with that group, then the register form's group choice:
 * join → waiting for approval; create → Home as the new group's owner (with "How a month works", as at sign-up).
 * Also Sign out and Delete my account (the R80 sheet, without group lines).
 */
@Component({
  selector: 'app-no-group-page',
  standalone: false,
  templateUrl: './no-group-page.html',
  styleUrl: './no-group-page.scss',
  providers: [{ provide: ErrorStateMatcher, useClass: TouchedErrorStateMatcher }],
})
export class NoGroupPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);

  protected readonly me = this.auth.userMe;
  protected readonly exit = computed(() => this.me()?.groupExit ?? null);
  protected readonly form = groupChoiceForm('join');
  protected readonly sending = signal(false);
  protected readonly formError = signal<string | null>(null);
  /** v17.7 (R82 AC6, design §42.8): stuck without a group (no code, nobody approves). */
  protected readonly writeToUs = supportMailto('ExpenseTracker — group');

  protected submit(): void {
    if (this.form.invalid || this.sending()) {
      this.form.markAllAsTouched();
      return;
    }
    const choice = groupChoiceValue(this.form);
    this.sending.set(true);
    this.formError.set(null);
    this.auth.chooseGroup(choice).subscribe({
      next: (me) => {
        // R67 AC1: a new group → Home shows "How a month works" once, as at sign-up.
        if (choice.mode === 'create' && me.kind === 'user') markFirstRun(me.user.id);
        void this.router.navigateByUrl(homeUrl(me));
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        if (!this.showFieldErrors(err)) this.formError.set(errorMessage(err));
      },
    });
  }

  /** The API names the fields `code` (join) or `group.code` / `group.name` (create, shared with register). */
  private showFieldErrors(err: HttpErrorResponse): boolean {
    const errors: Record<string, string> = err.error?.errors ?? {};
    let shown = false;
    for (const [field, message] of Object.entries(errors)) {
      const control = this.form.get(field.replace(/^group\./, ''));
      if (control) {
        control.setErrors({ server: message });
        control.markAsTouched();
        shown = true;
      }
    }
    return shown;
  }

  protected deleteAccount(): void {
    DeleteAccountSheet.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }

  protected signOut(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/welcome'));
  }
}
