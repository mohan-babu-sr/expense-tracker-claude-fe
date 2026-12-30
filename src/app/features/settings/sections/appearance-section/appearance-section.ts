import { Component, computed, inject } from '@angular/core';
import { LaptopKeys } from '../../../../core/services/laptop-keys.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { ColourTheme, Density, SettingsService, TextSize, ThemePreference } from '../../../../core/services/settings.service';
import { haptic } from '../../../../shared/utils/motion';

/** A choice in a segmented control (R47): the selected one shows a ✓ (NFR5). */
interface Choice<T> {
  value: T;
  label: string;
}

/**
 * Settings › Look & feel (R74 AC1, AC10; board "NewAppearance") — this device only: a live preview card, theme (R11),
 * colour (R65 AC3), text size + density (R47) as compact pickers, Vibrate on taps (R73 AC5, touch screens) and Ask
 * before saving table edits (R59 AC3, tablet + laptop — the phone has no table). Same rules and storage as before.
 */
@Component({
  selector: 'app-appearance-section',
  standalone: false,
  templateUrl: './appearance-section.html',
  styleUrls: ['../../settings-list.scss', '../section.scss', './appearance-section.scss'],
})
export class AppearanceSection {
  private readonly settingsService = inject(SettingsService);
  private readonly settings = this.settingsService.settings;

  protected readonly themeOptions: readonly Choice<ThemePreference>[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
  protected readonly colourOptions: readonly Choice<ColourTheme>[] = [
    { value: 'mint', label: 'Mint' },
    { value: 'lake', label: 'Lake' },
    { value: 'plum', label: 'Plum' },
  ];
  protected readonly textSizeOptions: readonly Choice<TextSize>[] = [
    { value: 'small', label: 'Small' },
    { value: 'default', label: 'Default' },
    { value: 'large', label: 'Large' },
    { value: 'larger', label: 'Larger' },
  ];
  protected readonly densityOptions: readonly Choice<Density>[] = [
    { value: 'comfortable', label: 'Comfortable' },
    { value: 'compact', label: 'Compact' },
  ];

  protected readonly theme = computed(() => this.settings().theme);
  protected readonly colour = computed(() => this.settings().palette);
  protected readonly textSize = computed(() => this.settings().textSize);
  protected readonly density = computed(() => this.settings().density);
  protected readonly haptics = computed(() => this.settings().haptics);
  protected readonly keys = inject(LaptopKeys);
  protected readonly shortcuts = computed(() => this.settings().shortcuts);
  private readonly layout = inject(LayoutService);
  /** R73 AC5: only on touch devices (no hover) — a laptop has nothing to tap. */
  protected readonly showHaptics = computed(() => !this.layout.hasHover());
  /** The preview's "Left to spend in December". */
  protected readonly monthName = new Date().toLocaleString('en-IN', { month: 'long' });

  protected setTheme(theme: ThemePreference): void {
    this.settingsService.update({ theme });
  }

  protected setColour(palette: ColourTheme): void {
    this.settingsService.update({ palette });
  }

  protected setTextSize(textSize: TextSize): void {
    this.settingsService.update({ textSize });
  }

  protected setDensity(density: Density): void {
    this.settingsService.update({ density });
  }

  protected setShortcuts(shortcuts: boolean): void {
    this.settingsService.update({ shortcuts });
  }

  protected setHaptics(haptics: boolean): void {
    this.settingsService.update({ haptics });
    if (haptics) haptic(); // feel it right away (this runs inside the toggle's tap)
  }
}
