import { Component, inject, input } from '@angular/core';
import { NotificationService } from '../../services/notification.service';
import { SettingsService } from '../../services/settings.service';

  /**
 * v14.0 — the eye button of privacy mode (R48 AC1, design §25.4): phone page header (v16.7), tablet rail, laptop side nav.
 * A toggle button (aria-pressed) whose name starts with the words it shows (NFR5 v13.2): "Hide amounts" /
 * "Show amounts". The snackbar confirms the change (also read by screen readers).
 */
@Component({
  selector: 'app-privacy-toggle',
  standalone: false,
  templateUrl: './privacy-toggle.html',
  styleUrl: './privacy-toggle.scss',
})
export class PrivacyToggle {
  /**
   * `icon`: round 48px icon button; `rail`: icon in a pill + short label under it; `word` (v16.3, R68 AC3): a
   * pill with the icon and its word beside it — "Hide" / "Show" (phone toolbar, laptop side nav).
   */
  readonly variant = input<'icon' | 'rail' | 'word'>('icon');

  private readonly settings = inject(SettingsService);
  private readonly notify = inject(NotificationService);
  protected readonly hidden = this.settings.amountsHidden;

  protected toggle(): void {
    this.settings.toggleAmounts();
    this.notify.success(this.hidden() ? 'Amounts hidden' : 'Amounts shown');
  }
}
