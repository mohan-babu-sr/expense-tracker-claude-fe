import { maskedMoney } from '../../shared/utils/privacy';

/** A theme colour as plain rgb(): the tokens are `light-dark(…)`, so the browser resolves them on a hidden element. */
function resolveThemeColor(token: string, fallback = 'rgb(0, 92, 187)'): string {
  if (typeof document === 'undefined') return fallback;
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || fallback;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** ₹1,23,457 — whole rupees for labels. "₹ ••••" in privacy mode (R48). */
export const formatInr = (value: number) => maskedMoney(() => inr.format(value));

/** Is the page in dark mode right now? Reads the theme's surface colour (the app's Light / Dark / System setting
 *  decides it via `color-scheme`, so matchMedia alone would be wrong when the user forces a theme). */
export function isDarkTheme(): boolean {
  const m = resolveThemeColor('--mat-sys-surface', 'rgb(255, 255, 255)').match(/\d+(\.\d+)?/g);
  if (!m) return false;
  const [r, g, b] = m.map(Number);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}
