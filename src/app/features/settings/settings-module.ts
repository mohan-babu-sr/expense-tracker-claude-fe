import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { SettingsRoutingModule } from './settings-routing-module';
import { SettingsPage } from './settings-page/settings-page';
import { GroupCodeSheet } from './group-code-sheet/group-code-sheet';
import { NameSheet } from './name-sheet/name-sheet';
import { SettingsRow } from './settings-row/settings-row';
import { ExportDataSheet } from './export-data-sheet/export-data-sheet';
import { FeedbackSheet } from './feedback-sheet/feedback-sheet';
import { LeaveGroupSheet } from './leave-group-sheet/leave-group-sheet';
import { MemberSheet } from './member-sheet/member-sheet';
import { ChangePinDialog } from './change-pin-dialog/change-pin-dialog';
import { PasskeysDialog } from './passkeys-dialog/passkeys-dialog';
import { NotificationsSection } from './sections/notifications-section/notifications-section';
import { SafeToSpendDialog } from './safe-to-spend-dialog/safe-to-spend-dialog';
import { SettingsHub } from './settings-hub/settings-hub';
import { ProfileSection } from './sections/profile-section/profile-section';
import { MembersSection } from './sections/members-section/members-section';
import { MoneySection } from './sections/money-section/money-section';
import { AppearanceSection } from './sections/appearance-section/appearance-section';
import { PrivacySection } from './sections/privacy-section/privacy-section';
import { HelpSection } from './sections/help-section/help-section';
import { NotCountedSheet } from './not-counted-sheet/not-counted-sheet';
import { SettingsSearch } from './settings-search/settings-search';
import { SettingsResults } from './settings-results/settings-results';

/** Lazy-loaded feature (R11, design §5). Imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [
    SettingsPage,
    ChangePinDialog,
    PasskeysDialog,
    NotificationsSection,
    SettingsRow,
    SafeToSpendDialog,
    SettingsHub,
    ProfileSection,
    MembersSection,
    MoneySection,
    AppearanceSection,
    PrivacySection,
    HelpSection,
    NotCountedSheet,
    GroupCodeSheet,
    NameSheet,
    MemberSheet,
    LeaveGroupSheet,
    ExportDataSheet, // v17.7 (R82 AC1)
    FeedbackSheet, // v17.7 (R82 AC7)
    SettingsSearch,
    SettingsResults,
  ],
  imports: [SharedModule, SettingsRoutingModule],
})
export class SettingsModule {}
