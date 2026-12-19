import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatChipListboxChange } from '@angular/material/chips';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { APP_VERSION } from '../../../core/app-version';
import { deviceLabel } from '../../../core/device-label';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { LEGAL } from '../../../core/legal';
import { FeedbackKind, FeedbackService } from '../../../core/services/feedback.service';
import { InstallService } from '../../../core/services/install.service';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../../shared/utils/server-errors';

export const FEEDBACK_MAX = 1000;

/**
 * Settings › Help & about › Send feedback (v17.7 R82 AC7, design §42.6): Idea / Bug / Other, a message (1–1000), the
 * app version and the kind of device added for us (and shown, so nothing is sent unseen) → POST /me/feedback →
 * "Thanks — your feedback was sent." The 6th in a day: the server's message under the box. No reply is sent, so the
 * sheet points to the email for that. A bottom sheet on the phone, a 440px dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-feedback-sheet',
  standalone: false,
  templateUrl: './feedback-sheet.html',
  styleUrls: ['../settings-dialog.scss', './feedback-sheet.scss'],
})
export class FeedbackSheet {
  private readonly feedback = inject(FeedbackService);
  private readonly notification = inject(NotificationService);
  private readonly install = inject(InstallService);
  private readonly dialogRef = inject(MatDialogRef<FeedbackSheet>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<FeedbackSheet>, { optional: true });

  protected readonly max = FEEDBACK_MAX;
  protected readonly email = LEGAL.email;
  protected readonly appVersion = APP_VERSION;
  protected readonly device = deviceLabel(this.install.isStandalone() || this.install.justInstalled());
  protected readonly kinds: { value: FeedbackKind; label: string }[] = [
    { value: 'idea', label: 'Idea' },
    { value: 'bug', label: 'Bug' },
    { value: 'other', label: 'Other' },
  ];
  protected readonly sending = signal(false);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    kind: ['idea' as FeedbackKind, Validators.required],
    // \S: a message of only spaces is empty (the server trims it too).
    text: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(FEEDBACK_MAX)]],
  });

  /** The kind last chosen — tapping the chosen chip again would leave none, so it is put back (always one kind). */
  private lastKind: FeedbackKind = 'idea';

  protected keepKind(event: MatChipListboxChange): void {
    if (event.value) this.lastKind = event.value as FeedbackKind;
    else this.form.controls.kind.setValue(this.lastKind);
  }

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(FeedbackSheet, { ariaLabel: 'Send feedback' });
    else dialog.open(FeedbackSheet, { width: '440px', maxWidth: 'calc(100vw - 32px)', ariaLabelledBy: 'feedback-title' });
  }

  protected send(): void {
    if (this.form.invalid || this.sending()) {
      this.form.markAllAsTouched();
      return;
    }
    const { kind, text } = this.form.getRawValue();
    this.sending.set(true);
    this.feedback.send({ kind, text: text.trim(), appVersion: APP_VERSION, device: this.device }).subscribe({
      next: () => {
        this.close();
        this.notification.success('Thanks — your feedback was sent.');
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        if (applyServerErrors(this.form, err)) return;
        if (err.status === 429) {
          // "You've sent 5 today. Try again tomorrow." — under the box, where the person is looking.
          this.form.controls.text.setErrors({ server: errorMessage(err) });
          this.form.controls.text.markAsTouched();
        } else {
          this.notification.error(errorMessage(err));
        }
      },
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
