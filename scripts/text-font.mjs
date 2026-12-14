// SELF-HOSTS Inter, the app's text font (v14.5, design §26.4) — same idea as icon-font.mjs (§26.2): download the
// woff2 files from Google once, here, and keep them in public/fonts/, where the service worker precaches them with
// the app. Before, Inter came from fonts.googleapis.com at run time; the installed iPhone app often cold-started
// without it and drew the iOS system font until a reload.
//
//   npm run text-font        → new inter-<subset>-<hash>.woff2 files + the preload / @font-face between the
//                              text-font:start / text-font:end markers in src/index.html
//
// Inter is a variable font: ONE file per subset covers every weight the app uses (400–700). Only latin (English) and
// latin-ext (₹ U+20B9 lives there) are kept; any other script falls back to the system font, as Tamil always did.
// Dev-time only — needs internet. Rerun only to update Inter.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = path.join(root, 'src', 'index.html');
const FONT_DIR = path.join(root, 'public', 'fonts');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const CSS_URL = 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap';
const SUBSETS = ['latin', 'latin-ext']; // latin first: it is the one preloaded

// Google's CSS: one "/* subset */ @font-face {…}" block per subset.
const css = await (await fetch(CSS_URL, { headers: { 'user-agent': UA } })).text();
const faces = new Map();
for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]+)\}/g)) {
  const url = m[2].match(/src:\s*url\((https:[^)]+)\)\s*format\('woff2'\)/)?.[1];
  const range = m[2].match(/unicode-range:\s*([^;]+);/)?.[1].trim();
  const weight = m[2].match(/font-weight:\s*([^;]+);/)?.[1].trim();
  if (url && range && weight) faces.set(m[1], { url, range, weight });
}

fs.mkdirSync(FONT_DIR, { recursive: true });
const kept = [];
const lines = [];
for (const subset of SUBSETS) {
  const face = faces.get(subset);
  if (!face) throw new Error(`No "${subset}" face in Google's CSS:\n${css.slice(0, 400)}`);
  if (face.weight !== '400 700') throw new Error(`Expected a variable font (400 700), got "${face.weight}"`);
  const res = await fetch(face.url, { headers: { 'user-agent': UA } });
  const font = Buffer.from(await res.arrayBuffer());
  if (!res.ok || font.subarray(0, 4).toString('latin1') !== 'wOF2') {
    throw new Error(`${subset} download failed: HTTP ${res.status}, ${font.length} bytes`);
  }
  // The hash in the name: a new Inter is a new URL, so no browser or service-worker cache serves the old one.
  const hash = crypto.createHash('sha256').update(font).digest('hex').slice(0, 10);
  const fileName = `inter-${subset}-${hash}.woff2`;
  fs.writeFileSync(path.join(FONT_DIR, fileName), font);
  kept.push(fileName);
  if (subset === 'latin') {
    lines.push(`<link rel="preload" href="/fonts/${fileName}" as="font" type="font/woff2" crossorigin />`);
  }
  lines.push(
    `<style>@font-face{font-family:'Inter';font-style:normal;font-weight:400 700;font-display:swap;` +
      `src:url(/fonts/${fileName}) format('woff2');unicode-range:${face.range}}</style>`,
  );
  console.log(`${subset} → public/fonts/${fileName} (${(font.length / 1024).toFixed(1)} kB)`);
}
for (const old of fs.readdirSync(FONT_DIR)) {
  if (/^inter-.*\.woff2$/.test(old) && !kept.includes(old)) fs.unlinkSync(path.join(FONT_DIR, old));
}

const html = fs.readFileSync(INDEX, 'utf8');
const re = /(<!-- text-font:start[^>]*-->)[\s\S]*?(<!-- text-font:end -->)/;
if (!re.test(html)) throw new Error('text-font:start / text-font:end markers not found in index.html');
const eol = html.includes('\r\n') ? '\r\n' : '\n';
const block = lines.map((line) => `    ${line}${eol}`).join('');
fs.writeFileSync(INDEX, html.replace(re, `$1${eol}${block}    $2`));
console.log('index.html updated');
