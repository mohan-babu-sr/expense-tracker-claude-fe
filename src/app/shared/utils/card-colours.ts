/** The colours of credit cards (v26.2, R128, design §83.7), the same in light and dark and in every colour theme. */
export const READY_COLOURS = [
  { id: 'blue', name: 'Blue', hex: '#3547a8' },
  { id: 'teal', name: 'Teal', hex: '#0e6470' },
  { id: 'green', name: 'Green', hex: '#1e6b4f' },
  { id: 'gold', name: 'Gold', hex: '#d8b35a' },
  { id: 'orange', name: 'Orange', hex: '#b4481a' },
  { id: 'brown', name: 'Brown', hex: '#7a3e12' },
  { id: 'red', name: 'Red', hex: '#a3202f' },
  { id: 'plum', name: 'Plum', hex: '#7b2d6e' },
  { id: 'violet', name: 'Violet', hex: '#5b3cb4' },
  { id: 'silver', name: 'Silver', hex: '#c5cbd3' },
  { id: 'black', name: 'Black', hex: '#22262e' },
] as const;

/** Not to choose: somebody else's card, and the card that isn't saved here. */
const OTHERS: Record<string, string> = { shared: '#4a5568', another: '#7b8494' };

/** A ready name, or `#rrggbb` as it is. */
export const hexOf = (shade: string): string => (shade.startsWith('#') ? shade : (READY_COLOURS.find((c) => c.id === shade)?.hex ?? OTHERS[shade] ?? OTHERS['shared']!));

/** WCAG relative luminance: 0 = black, 1 = white. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The writing on it: white while that reads well (3.5 : 1, it is large and bold), else nearly black. */
export const inkOn = (hex: string): string => (1.05 / (luminance(hex) + 0.05) >= 3.5 ? '#ffffff' : '#050505');

/** Would melt into the page: a nearly white card in light, a nearly black one in dark. */
export const edgeOf = (hex: string): 'pale' | 'deep' | null => (luminance(hex) > 0.72 ? 'pale' : luminance(hex) < 0.045 ? 'deep' : null);
