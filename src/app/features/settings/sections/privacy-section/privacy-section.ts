import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { InstallService } from '../../../../core/services/install.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { DeleteAccountSheet } from '../../../../shared/components/delete-account-sheet/delete-account-sheet';
import { ExportDataSheet } from '../../export-data-sheet/export-data-sheet';
import { ResponsiveDialogService } from '../../../../core/services/responsive-dialog.service';

/**
 * Settings › Privacy & data (R74 AC1, AC11). Start with amounts hidden (R48 AC3); v17.3 (R78 AC3) Legal: Terms of
 * use, Privacy policy; v17.5 (R80 AC1) Delete my account (active members); v17.7 (R82 AC1, AC4, design §42.5) Your data:
 * Export my data, What we keep (→ the Privacy policy's "How long" part).
 */
@Component({
  selector: 'app-privacy-section',
  standalone: false,
  templateUrl: './privacy-section.html',
  styleUrls: ['../../settings-list.scss', './privacy-section.scss'],
})
export class PrivacySection {
  private readonly settingsService = inject(SettingsService);
  /** Board "NewPrivacyData": the group is named after this device. */
  protected readonly deviceLabel = inject(InstallService).isIos ? 'On this iPhone' : 'On this device';
  protected readonly startHidden = computed(() => this.settingsService.settings().startHidden);

  private readonly auth = inject(AuthService);
  private readonly popups = inject(ResponsiveDialogService);
  /** Not the admin, not someone waiting to join (they cancel their request instead, R80 AC3). */
  protected readonly isMember = computed(() => this.auth.userMe()?.status === 'active');

  /** R82 AC3: "Export my data first" closes the delete sheet with 'export' → the export sheet opens. */
  protected openDelete(): void {
    DeleteAccountSheet.open(this.popups).subscribe((r) => {
      if (r === 'export') this.openExport();
    });
  }

  protected openExport(): void {
    ExportDataSheet.open(this.popups);
  }

  /** R48 AC3: switching it on also hides the amounts now — what you choose is what you see. */
  protected setStartHidden(startHidden: boolean): void {
    this.settingsService.update(startHidden ? { startHidden, hideAmounts: true } : { startHidden });
  }
}
