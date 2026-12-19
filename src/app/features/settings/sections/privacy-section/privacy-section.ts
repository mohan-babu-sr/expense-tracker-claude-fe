import { Component, computed, inject } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { AuthService } from '../../../../core/services/auth.service';
import { InstallService } from '../../../../core/services/install.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { DeleteAccountSheet } from '../../../../shared/components/delete-account-sheet/delete-account-sheet';
import { ExportDataSheet } from '../../export-data-sheet/export-data-sheet';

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
  private readonly dialog = inject(MatDialog);
  private readonly sheet = inject(MatBottomSheet);
  private readonly layout = inject(LayoutService);
  /** Not the admin, not someone waiting to join (they cancel their request instead, R80 AC3). */
  protected readonly isMember = computed(() => this.auth.userMe()?.status === 'active');

  private phone(): boolean {
    return this.layout.navMode() === 'bar';
  }

  /** R82 AC3: "Export my data first" closes the delete sheet with 'export' → the export sheet opens. */
  protected openDelete(): void {
    DeleteAccountSheet.open(this.dialog, this.sheet, this.phone()).subscribe((r) => {
      if (r === 'export') this.openExport();
    });
  }

  protected openExport(): void {
    ExportDataSheet.open(this.dialog, this.sheet, this.phone());
  }

  /** R48 AC3: switching it on also hides the amounts now — what you choose is what you see. */
  protected setStartHidden(startHidden: boolean): void {
    this.settingsService.update(startHidden ? { startHidden, hideAmounts: true } : { startHidden });
  }
}
