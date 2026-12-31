import { Injectable, inject } from '@angular/core';
import { NotificationService } from './notification.service';

/** The group's code for others: copy it, or open the phone's share sheet (R13 AC7, R72 AC4; v26.1 also at the end of Create account). */
@Injectable({ providedIn: 'root' })
export class InviteService {
  private readonly notification = inject(NotificationService);

  copy(code: string): void {
    // Clipboard API needs https or localhost; on plain-http LAN testing it is missing → say so.
    if (!navigator.clipboard) {
      this.notification.error(`Copy not available here — the code is ${code}`);
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => this.notification.success('Group code copied'),
      () => this.notification.error(`Couldn't copy — the code is ${code}`),
    );
  }

  /** The phone's share sheet (WhatsApp, Messages…); where there is none, copy the code instead. */
  share(code: string, groupName: string): void {
    if (typeof navigator.share !== 'function') {
      this.copy(code);
      return;
    }
    navigator
      .share({ title: 'Join ' + groupName, text: `Join "${groupName}" on ExpenseTracker — use the group code ${code} when you create your account.` })
      .catch(() => undefined); // closing the share sheet is not an error
  }
}
