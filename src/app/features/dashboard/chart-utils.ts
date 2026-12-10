import { maskedMoney } from '../../shared/utils/privacy';

/**
 * Chart.js draws on a <canvas>, which cannot use CSS variables (and our M3 theme values are
 * `light-dark(…)` expressions). Let the browser resolve a theme token to a plain rgb() string
 * by applying it to a hidden element and reading the computed color.
 */
export function resolveThemeColor(token: string, fallback = 'rgb(0, 92, 187)'): string {
  if (typeof document === 'undefined') return fallback;
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || fallback;
}

/** Same rgb color with transparency, e.g. rgb(1, 2, 3) → rgba(1, 2, 3, 0.35). */
export function withAlpha(rgb: string, alpha: number): string {
  const m = rgb.match(/\d+(\.\d+)?/g);
  return m && m.length >= 3 ? `rgba(${m[0]}, ${m[1]}, ${m[2]}, ${alpha})` : rgb;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** ₹1,23,457 — compact rupees for axis ticks and tooltips. "₹ ••••" in privacy mode (R48). */
export const formatInr = (value: number) => maskedMoney(() => inr.format(value));

const inrShort = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });

/** ₹12.4K / ₹1.2L — short rupees for labels on bars and axis ticks (v11, design §20.5). Privacy mode (R48): no
 *  label at all — a mask on every bar and tick would only be noise; the bars keep their shape. */
export const formatInrShort = (value: number) => maskedMoney(() => inrShort.format(value), '');

/** Is the page in dark mode right now? Reads the theme's surface colour (the app's Light / Dark / System setting
 *  decides it via `color-scheme`, so matchMedia alone would be wrong when the user forces a theme). */
export function isDarkTheme(): boolean {
  const m = resolveThemeColor('--mat-sys-surface', 'rgb(255, 255, 255)').match(/\d+(\.\d+)?/g);
  if (!m) return false;
  const [r, g, b] = m.map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}
