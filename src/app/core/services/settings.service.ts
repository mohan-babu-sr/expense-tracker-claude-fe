import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { amountsHidden } from '../../shared/utils/privacy';
import { hapticsOn } from '../../shared/utils/motion';
import { readJson, writeJson } from '../../shared/utils/storage';

export type ThemePreference = 'system' | 'light' | 'dark';
/** v14.0 (R47 AC1): 90 % · 100 % · 115 % · 130 % of the browser's text size. */
export type TextSize = 'small' | 'default' | 'large' | 'larger';
/** v14.0 (R47 AC2). */
export type Density = 'comfortable' | 'compact';
/** v16.0 (R65 AC3, design §31.3): the colour of page and accent. v24.1 (R120 AC1): Mint (default), Lake, Plum (DESIGN.md §2.1). */
export type ColourTheme = 'mint' | 'lake' | 'plum';

/**
 * User preferences (R11). Add future settings as new fields here + in DEFAULT_SETTINGS;
 * old saved data without the field simply gets the default.
 */
export interface AppSettings {
  theme: ThemePreference;
  /** v16.0 (R65 AC3): Settings › Look & feel › Colour. */
  palette: ColourTheme;
  textSize: TextSize;
  density: Density;
  /** v14.0 (R48 AC3): privacy mode is on — remembered on this device. */
  hideAmounts: boolean;
  /** v14.0 (R48 AC3): open the app with amounts hidden every time. */
  startHidden: boolean;
  /** v14.2 (R56 AC3): the installed app's icon shows how many Upcoming items are due — on unless switched off. */
  appBadge: boolean;
  /** v14.3 (R59 AC3): a change typed in the expense table asks "Change amount from ₹250 to ₹300?" first. */
  confirmTableEdits: boolean;
  /** v16.8 (R73 AC5): a light tap on number-pad keys and the R38 AC4 moments — on unless switched off. */
  haptics: boolean;
  /** v24.1 (R120 AC17): the laptop's keys N, / and ?. */
  shortcuts: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  palette: 'mint',
  textSize: 'default',
  density: 'comfortable',
  hideAmounts: false,
  startHidden: false,
  appBadge: true,
  confirmTableEdits: true,
  haptics: true,
  shortcuts: true,
};

/** ⚠ Also used by the no-flash script public/theme-init.js — keep both in sync. */
export const SETTINGS_STORAGE_KEY = 'expense-tracker.settings';

const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const PALETTES: readonly ColourTheme[] = ['mint', 'lake', 'plum'];
/** v24.1 (R120 AC2): the themes before v24.1 → the ones that took their place. ⚠ Same in theme-init.js. */
const OLD_PALETTES: Readonly<Record<string, ColourTheme>> = { ocean: 'lake', violet: 'plum' };
/** v26.0 (R124): dark is one soft black for all three colours. ⚠ Same in theme-init.js and index.html. */
const DARK_PAGE = '#0e0f11';
/** Status bar = page colour, [light, dark] (`bg` in shared/styles/_variables.scss). ⚠ Same in theme-init.js; checked by ui/colour-themes. */
const PAGE_COLOURS: Readonly<Record<ColourTheme, readonly [string, string]>> = {
  mint: ['#dcede6', DARK_PAGE],
  lake: ['#dae8f2', DARK_PAGE],
  plum: ['#f1e3ee', DARK_PAGE],
};
/** v26.1: $public-colors `deep`. */
const PUBLIC_COLOURS: readonly [string, string] = ['#063f31', '#052c23'];
const TEXT_SIZES: readonly TextSize[] = ['small', 'default', 'large', 'larger'];
const DENSITIES: readonly Density[] = ['comfortable', 'compact'];

/** Picks `value` when it is one of `allowed`, else the default — stored data is never trusted. */
function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/**
 * Device-local settings (design §6 "Light / dark theme").
 * Stored in localStorage, not on the server: there's no login in v1, so a server value would apply
 * the same theme to every device. Changes are saved and applied automatically by an effect.
 */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly document = inject(DOCUMENT);
  private readonly state = signal<AppSettings>(this.load());

  /** v26.1 (R125, design §82.2): a page with the green top is open (the shell sets it). */
  readonly publicPage = signal(false);

  /** Current settings (read-only signal). */
  readonly settings = this.state.asReadonly();

  /** R48: every amount shows as "₹ ••••" (the eye buttons in the toolbar / rail / side nav). */
  readonly amountsHidden = computed(() => this.state().hideAmounts);

  constructor() {
    // Runs now and after every change: persist + apply the theme to <html>.
    effect(() => {
      const settings = this.state();
      this.save(settings);
      this.applyTheme(settings);
      this.applyAttribute('data-palette', settings.palette, 'mint'); // R65 AC3 (styles.scss html[data-palette])
      this.applyAttribute('data-text-size', settings.textSize, 'default'); // R47 AC1 (styles.scss)
      this.applyAttribute('data-density', settings.density, 'comfortable'); // R47 AC2
      hapticsOn.set(settings.haptics); // R73 AC5 — read by haptic() (shared/utils/motion.ts)
      amountsHidden.set(settings.hideAmounts); // R48 — the signal every formatter reads (shared/utils/privacy.ts)
      // v16.3 (R68 AC3): hidden amounts also drop Home's red / green — CSS keys off html[data-amounts-hidden]
      this.document.documentElement.toggleAttribute('data-amounts-hidden', settings.hideAmounts);
    });
  }

  update(changes: Partial<AppSettings>): void {
    this.state.update((current) => ({ ...current, ...changes }));
  }

  /** R48 AC1: the eye button. */
  toggleAmounts(): void {
    this.update({ hideAmounts: !this.state().hideAmounts });
  }

  /** Sets `name` on <html>, or removes it for the default value (theme-init.js does the same before paint). */
  private applyAttribute(name: string, value: string, defaultValue: string): void {
    const root = this.document.documentElement;
    if (value === defaultValue) root.removeAttribute(name);
    else root.setAttribute(name, value);
  }

  private applyTheme({ theme, palette }: AppSettings): void {
    const root = this.document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    this.applyThemeColor(theme, palette);
  }

  /**
   * R16 AC3: the phone's status bar follows the app's colours. index.html has one theme-color meta per OS scheme (light / dark);
   * for an explicit choice both get that half, for System each keeps its own.
   */
  private applyThemeColor(theme: ThemePreference, palette: ColourTheme): void {
    for (const meta of this.document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"][media]')) {
      const dark = theme === 'system' ? meta.media.includes('dark') : theme === 'dark';
      meta.content = (this.publicPage() ? PUBLIC_COLOURS : PAGE_COLOURS[palette])[dark ? 1 : 0];
    }
  }

  /** Never trust stored data: anything unknown/invalid falls back to the defaults. */
  private load(): AppSettings {
    const raw = (readJson(SETTINGS_STORAGE_KEY) ?? {}) as Partial<AppSettings>;
    return {
      theme: oneOf(raw.theme, THEMES, DEFAULT_SETTINGS.theme),
      palette: oneOf(OLD_PALETTES[raw.palette as string] ?? raw.palette, PALETTES, DEFAULT_SETTINGS.palette),
      textSize: oneOf(raw.textSize, TEXT_SIZES, DEFAULT_SETTINGS.textSize),
      density: oneOf(raw.density, DENSITIES, DEFAULT_SETTINGS.density),
      // R48 AC3: "Start with amounts hidden" wins over how the app was left.
      hideAmounts: raw.startHidden === true || raw.hideAmounts === true,
      startHidden: raw.startHidden === true,
      appBadge: raw.appBadge !== false, // default on (R56 AC3)
      confirmTableEdits: raw.confirmTableEdits !== false, // default on (R59 AC3)
      haptics: raw.haptics !== false, // default on (R73 AC5)
      shortcuts: raw.shortcuts !== false,
    };
  }

  private save(settings: AppSettings): void {
    writeJson(SETTINGS_STORAGE_KEY, settings);
  }
}
