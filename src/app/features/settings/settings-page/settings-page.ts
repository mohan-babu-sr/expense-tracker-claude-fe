import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { AppBadgeService } from '../../../core/services/app-badge.service';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { InstallService } from '../../../core/services/install.service';
import { LayoutService } from '../../../core/services/layout.service';
import { PasskeyService } from '../../../core/services/passkey.service';
import { SignOutService } from '../../../core/services/sign-out.service';
import { EmailDialog } from '../../../shared/components/email-dialog/email-dialog';
import { FormWindow } from '../../../shared/components/form/form-window';
import { ChangePinDialog } from '../change-pin-dialog/change-pin-dialog';
import { DeleteAccountSheet } from '../../../shared/components/delete-account-sheet/delete-account-sheet';
import { GroupCodeSheet } from '../group-code-sheet/group-code-sheet';
import { ExportDataSheet } from '../export-data-sheet/export-data-sheet';
import { FeedbackSheet } from '../feedback-sheet/feedback-sheet';
import { LeaveGroupSheet } from '../leave-group-sheet/leave-group-sheet';
import { NotCountedSheet } from '../not-counted-sheet/not-counted-sheet';
import { openGroupName, openMyName } from '../name-sheet/names';
import { PasskeysDialog } from '../passkeys-dialog/passkeys-dialog';
import { SafeToSpendDialog } from '../safe-to-spend-dialog/safe-to-spend-dialog';
import { groupsOf, resolveSection, SearchContext, SectionContext, sectionsFor, SettingsPopup } from '../settings-sections';
import { CardPayments } from '../../../shared/components/card-payment-sheet/card-payment-sheet';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';

/**
 * Settings — the shell (R74 AC1–AC4, AC14; design §34.1–34.2). It reads `?tab=` and decides what to show:
 * - phone + tablet: no / unknown section → the hub; a section → its sub-page with Back;
 * - laptop (side nav): the list of sections on the left, the chosen one (default Your account) in the pane.
 * The seven pages are their own components (sections/), the same on every device. Old keys work as aliases
 * (settings-sections.ts). `open=<popup>` opens that popup once (R73 AC6 Notifications; v16.9 search results).
 * v16.9 (R74 AC5, design §34.4): the search box sits above the hub (phone / tablet) or right of the title (laptop);
 * while it has text, the results replace the hub's groups / the pane.
 */
@Component({
  selector: 'app-settings-page',
  standalone: false,
  templateUrl: './settings-page.html',
  styleUrls: ['../settings-list.scss', './settings-page.scss'],
})
export class SettingsPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly popups = inject(ResponsiveDialogService);
  private readonly payments = inject(CardPayments);
  private readonly forms = inject(FormWindow);
  private readonly groupService = inject(GroupService);
  private readonly signOuts = inject(SignOutService);

  /** Laptop = list + pane; phone and tablet (the rail leaves too little width) = hub + sub-pages (§34.5). */
  private readonly layout = inject(LayoutService);
  protected readonly laptop = computed(() => this.layout.navMode() === 'side');
  protected readonly phone = computed(() => this.layout.navMode() === 'bar');
  protected readonly group = this.groupService.group;

  /** Group sections (Notifications, Members, Money) only for an active member — not the admin or a pending account. */
  private readonly ctx = computed<SectionContext>(() => ({
    isMember: this.auth.userMe()?.status === 'active',
    isOwner: this.auth.isOwner(),
  }));
  protected readonly sections = computed(() => sectionsFor(this.ctx()));
  protected readonly groups = computed(() => groupsOf(this.sections()));
  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  /** The open section; on the laptop an unknown / missing one is Your account, elsewhere null (= the hub). */
  protected readonly section = computed(
    // Links from before v24.1 say `tab=money&open=notifications`; it is a page now.
    () => resolveSection(this.query().get('open') === 'notifications' ? 'notifications' : this.query().get('tab'), this.ctx()) ?? (this.laptop() ? this.sections()[0] : null),
  );

  /** The search text (R74 AC5); results show while it isn't blank. */
  protected readonly searchText = signal('');
  protected readonly searching = computed(() => this.searchText().trim() !== '');
  private readonly install = inject(InstallService);
  private readonly passkeys = inject(PasskeyService);
  private readonly badgeSupported = inject(AppBadgeService).supported;
  /** What the search may offer to this person on this device. */
  protected readonly searchCtx = computed<SearchContext>(() => ({
    ...this.ctx(),
    isUser: !!this.auth.userMe(),
    touch: !this.layout.hasHover(),
    hasTable: this.layout.navMode() !== 'bar',
    badge: this.badgeSupported,
    passkeys: this.passkeys.supported(),
    installed: this.install.isStandalone() || this.install.justInstalled(),
  }));

  constructor() {
    // Fresh members / join requests each time Settings opens (the cached copy may be minutes old).
    if (this.auth.userMe()?.status === 'active') this.groupService.refresh().subscribe({ error: () => undefined });
  }

  protected readonly goBack = () => this.backToHub();

  protected backToHub(): void {
    void this.router.navigate(['/settings']);
  }

  protected signOut(): void {
    this.signOuts.signOut();
  }

  /**
   * `?open=` opens a popup once, then the param is dropped (a reload doesn't open it again). v16.8 (R73 AC6): Home's
   * "Turn on reminders" → open=notifications; v16.9 (R74 AC5): a search result's popup. Member popups only for a
   * signed-in member; anything else is ignored.
   */
  private readonly openers: Record<SettingsPopup, () => void> = {
    'safe-to-spend': () => SafeToSpendDialog.open(this.popups),
    'not-counted': () => NotCountedSheet.open(this.popups),
    name: () => openMyName(this.forms, this.auth),
    pin: () => ChangePinDialog.open(this.forms).subscribe(),
    email: () =>
      EmailDialog.open(this.popups, { current: this.auth.userMe()?.user.email ?? null }).subscribe(),
    'face-id': () => PasskeysDialog.open(this.popups).subscribe(),
    // v17.5 (R80 AC1): active members only — the search offers it only to them, a typed link is ignored otherwise
    // v17.7 (R82 AC3): "Export my data first" in the delete sheet opens the export sheet
    'delete-account': () => {
      if (this.ctx().isMember) {
        DeleteAccountSheet.open(this.popups, this.payments).subscribe((r) => {
          if (r === 'export') this.openers['export-data']();
        });
      }
    },
    // v17.7 (R82 AC1): Export my data — any active member
    'export-data': () => {
      if (this.ctx().isMember) ExportDataSheet.open(this.popups);
    },
    // v17.7 (R82 AC7): Send feedback — any active member (the server refuses a pending account)
    feedback: () => {
      if (this.ctx().isMember) FeedbackSheet.open(this.popups);
    },
    // v17.6 (R81 AC9): the owner's sheets only for the owner; Leave group for any active member
    'group-name': () => {
      if (this.ctx().isOwner) openGroupName(this.forms, this.groupService);
    },
    'group-code': () => {
      if (this.ctx().isOwner) GroupCodeSheet.open(this.popups);
    },
    'leave-group': () => {
      if (this.ctx().isMember) LeaveGroupSheet.open(this.popups, this.payments).subscribe();
    },
  };
  private readonly requestedOpen = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('open'))), {
    initialValue: null,
  });
  private readonly openParam = effect(() => {
    const key = this.requestedOpen();
    if (!key || !this.auth.userMe()) return;
    untracked(() => {
      void this.router.navigate([], { relativeTo: this.route, queryParams: { open: null, ...(key === 'notifications' && { tab: key }) }, queryParamsHandling: 'merge', replaceUrl: true });
      if (Object.hasOwn(this.openers, key)) this.openers[key as SettingsPopup]();
    });
  });
}
