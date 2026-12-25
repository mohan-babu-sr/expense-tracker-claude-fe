import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroupDirective, ValidationErrors, Validators } from '@angular/forms';
import { switchMap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AdminService } from '../../../core/services/admin.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';

/** Same rule as the server (R106 AC3): everybody tries "admin" first. */
function notObvious(control: AbstractControl): ValidationErrors | null {
  return /admin/i.test(String(control.value ?? '')) ? { obvious: true } : null;
}

/** v19.8 (R106 AC3, design §65): the name the admin signs in with. */
@Component({
  selector: 'app-admin-name-card',
  standalone: false,
  templateUrl: './admin-name-card.html',
  styleUrl: '../change-password-page/change-password-page.scss',
})
export class AdminNameCard {
  private readonly admin = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);

  protected readonly name = computed(() => {
    const me = this.auth.me();
    return me?.kind === 'admin' ? me.username : '';
  });
  protected readonly saving = signal(false);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(50), Validators.pattern(/^\s*[A-Za-z0-9._-]+\s*$/), notObvious]],
    currentPassword: ['', Validators.required],
  });

  protected nameError(): string {
    const e = this.form.controls.username.errors ?? {};
    if (e['server']) return e['server'];
    if (e['required']) return 'Enter a new name';
    if (e['obvious']) return 'Choose a name without "admin"';
    if (e['pattern']) return 'Only letters, digits, dot, dash and underscore';
    return e['minlength'] ? 'At least 8 characters' : 'At most 50 characters';
  }

  protected save(directive: FormGroupDirective): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const { username, currentPassword } = this.form.getRawValue();
    this.saving.set(true);
    this.admin
      .changeUsername(username.trim(), currentPassword, skipErrorSnackbar())
      .pipe(switchMap(() => this.auth.refresh()))
      .subscribe({
        next: () => {
          this.saving.set(false);
          directive.resetForm();
          this.notification.success('Admin name changed. Use it the next time you sign in');
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          if (!applyServerErrors(this.form, err)) this.notification.error(errorMessage(err));
        },
      });
  }
}
