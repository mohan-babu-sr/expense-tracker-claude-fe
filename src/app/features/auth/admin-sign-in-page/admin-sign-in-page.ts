import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { Meta } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { AuthService, homeUrl } from '../../../core/services/auth.service';
import { slowRequestFlag } from '../../../shared/utils/slow-request';

/**
 * Admin sign in with username + password (R13 AC5). v17.4 (R79): unlisted — no public page links here (the owner
 * bookmarks it) — and only this page tells search engines not to list it (no robots.txt line: that would name it).
 */
@Component({
  selector: 'app-admin-sign-in-page',
  standalone: false,
  templateUrl: './admin-sign-in-page.html',
  styleUrl: './admin-sign-in-page.scss',
})
export class AdminSignInPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });
  protected readonly showPassword = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly slowFlag = slowRequestFlag();

  constructor() {
    // R79 AC3 (design §39.2): "noindex, nofollow" while this page is open; removed when leaving it in the app.
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    inject(DestroyRef).onDestroy(() => meta.removeTag('name="robots"'));
  }

  protected submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    const { username, password } = this.form.getRawValue();
    this.submitting.set(true);
    this.formError.set(null);
    this.slowFlag.start();

    this.auth.adminLogin(username.trim(), password).subscribe({
      next: (me) => {
        this.slowFlag.stop();
        void this.router.navigateByUrl(homeUrl(me));
      },
      error: (err: HttpErrorResponse) => {
        this.slowFlag.stop();
        this.submitting.set(false);
        this.formError.set(errorMessage(err));
        this.form.controls.password.reset();
      },
    });
  }
}
