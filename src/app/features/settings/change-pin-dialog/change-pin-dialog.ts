import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { formPopup } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { PIN_PATTERN, notEasyPin, sameAs } from '../../../shared/utils/validators';

/**
 * Settings → Account → Change PIN (R13 AC4; v24.0 look: R119). Same validation and server-error
 * mapping as the old inline form. Success signs out the other devices (server) and closes with true.
 */
@Component({
  selector: 'app-change-pin-dialog',
  standalone: false,
  templateUrl: './change-pin-dialog.html',
})
export class ChangePinDialog {
  private readonly auth = inject(AuthService);
  private readonly notification = inject(NotificationService);
  protected readonly popup = formPopup<boolean>();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    currentPin: ['', Validators.required],
    newPin: ['', [Validators.required, Validators.pattern(PIN_PATTERN), notEasyPin]],
    confirmPin: ['', [Validators.required, sameAs('newPin')]],
  });

  constructor() {
    const { newPin, confirmPin } = this.form.controls;
    newPin.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => confirmPin.updateValueAndValidity());
  }

  /** Emits true when the PIN was changed. */
  static open(forms: FormWindow): Observable<boolean> {
    return forms.open<ChangePinDialog, undefined, boolean>(ChangePinDialog, { label: 'Change PIN', start: 'text' }).pipe(map(Boolean));
  }

  protected error(field: keyof typeof this.form.controls): string {
    const words = {
      currentPin: { else: 'Enter your PIN' },
      newPin: { easyPin: 'Too easy: not 1111 or 1234', else: '4 to 6 digits' },
      confirmPin: { required: 'Enter it again', else: 'PINs don’t match' },
    };
    return this.popup.error(this.form.controls[field], words[field]);
  }

  protected save(): void {
    if (!this.popup.check(this.form)) return;
    const { currentPin, newPin } = this.form.getRawValue();
    this.popup.send(this.auth.changePin(currentPin, newPin, skipErrorSnackbar()), this.form, () => {
      this.notification.success('PIN changed. Your other devices were signed out.');
      this.popup.finish(true);
    });
  }
}
