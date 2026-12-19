import { Component, computed, inject, signal } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs';
import { APP_VERSION } from '../../../../core/app-version';
import { LEGAL, supportMailto } from '../../../../core/legal';
import { RELEASE_NOTES } from '../../../../core/release-notes';
import { AppUpdateService } from '../../../../core/services/app-update.service';
import { AuthService } from '../../../../core/services/auth.service';
import { InstallService } from '../../../../core/services/install.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { FirstRunSheet } from '../../../../shared/components/first-run-sheet/first-run-sheet';
import { SalaryDialog } from '../../../../shared/components/salary-dialog/salary-dialog';
import { currentMonth } from '../../../../shared/utils/date.utils';
import { FeedbackSheet } from '../../feedback-sheet/feedback-sheet';

/**
 * Settings › Help & about (R74 AC1, AC12; board "NewHelpAbout"): logo, version + Check (Check for update, R24), What's
 * new in this version (`RELEASE_NOTES`, design §34.9), How a month works (the first-run guide, R67), v17.7 (R82
 * AC5–AC7, design §42.6) Questions and answers, Write to us, Send feedback, and Install app only while the app is not
 * installed (R16 AC6).
 */
@Component({
  selector: 'app-help-section',
  standalone: false,
  templateUrl: './help-section.html',
  styleUrls: ['../../settings-list.scss', './help-section.scss'],
})
export class HelpSection {
  private readonly appUpdate = inject(AppUpdateService);
  private readonly notification = inject(NotificationService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);
  protected readonly install = inject(InstallService);
  protected readonly appVersion = APP_VERSION; // R24 AC3: which version is running
  protected readonly notes = RELEASE_NOTES[APP_VERSION] ?? [];
  protected readonly updateReady = this.appUpdate.updateReady;
  protected readonly checkingUpdate = signal(false);
  protected readonly installed = computed(() => this.install.isStandalone() || this.install.justInstalled());
  /** The guide is about a group's month → only for an active member (not the admin, not a pending member). */
  protected readonly groupName = computed(() => {
    const me = this.auth.userMe();
    return me?.kind === 'user' && me.user.status === 'active' ? (me.group?.name ?? null) : null;
  });

  /** v17.7 (R82 AC6): the one support address (core/legal.ts); the subject says which version wrote. */
  protected readonly email = LEGAL.email;
  protected readonly writeToUs = supportMailto(`ExpenseTracker ${APP_VERSION}`);
  /** v17.7 (R82 AC7): any active member, "no group yet" too — not a pending account, not the site admin. */
  protected readonly canSendFeedback = computed(() => this.auth.userMe()?.status === 'active');

  protected openFeedback(): void {
    FeedbackSheet.open(this.dialog, this.sheet, this.layout.navMode() === 'bar');
  }

  protected checkForUpdate(): void {
    this.checkingUpdate.set(true);
    // On success the page reloads; we only get past this when it failed (the service shows the snackbar).
    void this.appUpdate.checkNow().finally(() => this.checkingUpdate.set(false));
  }

  /** Same guide as Home's first run (R67); its last page's "Enter salary" opens the salary dialog here too. */
  protected openGuide(groupName: string): void {
    FirstRunSheet.open(this.dialog, this.sheet, this.layout.navMode() === 'bar', { groupName })
      .pipe(filter((result) => result === 'salary'))
      .subscribe(() => {
        const user = this.auth.userMe()?.user;
        if (user) SalaryDialog.open(this.dialog, { user, month: currentMonth(), amount: null, isMe: true }).subscribe();
      });
  }

  protected installApp(): void {
    void this.install.install().then((outcome) => {
      // On success the browser shows its own confirmation and `appinstalled` switches the row away.
      if (outcome === 'dismissed') this.notification.success('No problem — you can install it later from here.');
    });
  }
}
