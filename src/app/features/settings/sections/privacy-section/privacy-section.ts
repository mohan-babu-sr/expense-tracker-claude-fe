import { Component, computed, inject } from '@angular/core';
import { InstallService } from '../../../../core/services/install.service';
import { SettingsService } from '../../../../core/services/settings.service';

/**
 * Settings › Privacy & data (R74 AC1, AC11). Start with amounts hidden (R48 AC3); v17.3 (R78 AC3) Legal: Terms of
 * use, Privacy policy. Later phases add Export my data, What we keep and Delete my account here.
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

  /** R48 AC3: switching it on also hides the amounts now — what you choose is what you see. */
  protected setStartHidden(startHidden: boolean): void {
    this.settingsService.update(startHidden ? { startHidden, hideAmounts: true } : { startHidden });
  }
}
