import { APP_VERSION } from '../../core/app-version';

/**
 * The last shape of each page, kept on this device (v18.1, R88 AC2–AC3, design §48) so the loading placeholder can draw
 * exactly what comes. Only positions and sizes: a text line's width is one of a few steps, and anything with a digit
 * or ₹ always gets the same width, so no name or amount can be read from it. Gone after signing out.
 */
const KEY = 'et-shapes';
const MAX_PAGES = 24;
const MAX_PIECES = 160;
const MAX_Y = 2000;

/** c = card, h = hero card (accent glow), s = grey shape. */
export type PieceKind = 'c' | 'h' | 's';
/** [kind, x, y, width, height, corner radius] in px, from the placeholder's top left. */
export type Piece = [PieceKind, number, number, number, number, number];
export interface PageShape {
  h: number;
  b: Piece[];
}
interface Store {
  v: string;
  p: Record<string, PageShape>;
}

/** Another window width or text size = another shape. */
const keyOf = (page: string) => `${page}|${innerWidth}|${getComputedStyle(document.documentElement).fontSize}`;

function read(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null;
    if (raw?.v === APP_VERSION && raw.p) return raw;
  } catch {
    // unreadable → start again
  }
  return { v: APP_VERSION, p: {} };
}

export function recallShape(page: string): PageShape | null {
  const shape = read().p[keyOf(page)];
  return shape?.h > 0 && Array.isArray(shape.b) ? shape : null;
}

export function clearShapes(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked: nothing was kept
  }
}

/** Measures `elements` (what took the placeholder's place) and keeps the result. `top` = where the placeholder began. */
export function rememberShape(page: string, elements: Element[], left: number, top: number): void {
  const pieces: Piece[] = [];
  for (const el of elements) collect(el, null, left, top, pieces);
  const bottom = Math.max(0, ...elements.map((el) => el.getBoundingClientRect().bottom - top));
  if (!pieces.length || bottom < 1) return;
  const store = read();
  const key = keyOf(page);
  delete store.p[key]; // last used goes to the end
  store.p[key] = { h: Math.round(bottom), b: pieces.slice(0, MAX_PIECES) };
  for (const old of Object.keys(store.p).slice(0, -MAX_PAGES)) delete store.p[old];
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // full or blocked: the usual shape is shown
  }
}

const NO_COLOUR = /^(transparent|rgba\(0, 0, 0, 0\))$|\/ 0\)$/;
type Edges = [left: number, right: number];
const DRAWN = 'canvas, svg, img, mat-icon, mat-progress-spinner';

/** `card` = the left and right edge of the card this is in; null = not in a card yet. */
function collect(el: Element, card: Edges | null, left: number, top: number, out: Piece[]): void {
  if (out.length >= MAX_PIECES || el.classList.contains('cdk-visually-hidden')) return;
  const css = getComputedStyle(el);
  if (css.display === 'none' || css.visibility === 'hidden' || css.opacity === '0') return;
  const r = el.getBoundingClientRect();
  if (r.top - top > MAX_Y) return;
  const add = (kind: PieceKind, x: number, y: number, w: number, h: number, radius: number) =>
    out.push([kind, Math.round(x - left), Math.round(y - top), Math.round(w), Math.round(h), Math.round(Math.min(radius, h / 2, w / 2))]);

  if (r.width >= 2 && r.height >= 2) {
    const radius = parseFloat(css.borderTopLeftRadius) || 0;
    const filled = !NO_COLOUR.test(css.backgroundColor) || css.backgroundImage !== 'none';
    if (el.matches(DRAWN)) {
      add('s', r.left, r.top, r.width, r.height, el.matches('canvas, svg, img') ? 12 : r.height / 2);
      return;
    }
    if (filled && card === null && r.width >= 120 && r.height >= 40 && radius >= 12 && !el.matches('button, a')) {
      add(css.backgroundImage.includes('radial-gradient') ? 'h' : 'c', r.left, r.top, r.width, r.height, radius);
      card = [r.left, r.right];
    } else if (filled && r.height <= 60 && (radius > 0 || r.height <= 12)) {
      add('s', r.left, r.top, r.width, r.height, radius); // an icon tile, a chip, a bar, a button
      return;
    }
  }
  for (const node of el.childNodes) {
    if (node instanceof Element) collect(node, card, left, top, out);
    else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) text(node, card ?? [left, innerWidth], add);
  }
}

/** A text's drawn width: the largest of these that fits it, so the words can't be told from it (R88 AC3). */
const STEPS = [280, 160, 80, 40, 24];

/** One grey line per line of text. With a digit or ₹: always the same width, held at the end nearer the card's edge (a long amount can't be told from a short one). */
function text(node: Node, [cardLeft, cardRight]: Edges, add: (kind: PieceKind, x: number, y: number, w: number, h: number, radius: number) => void): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  const secret = /[\d₹•]/.test(node.textContent ?? '');
  for (const r of range.getClientRects()) {
    if (r.width < 2 || r.height < 2) continue;
    const h = r.height * 0.55;
    const w = secret ? r.height * 2.5 : (STEPS.find((step) => step <= r.width) ?? 16);
    add('s', secret && cardRight - r.right < r.left - cardLeft ? r.right - w : r.left, r.top + (r.height - h) / 2, w, h, h / 2);
  }
}
