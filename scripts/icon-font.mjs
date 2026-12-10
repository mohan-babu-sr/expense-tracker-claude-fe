// Builds the Material Symbols Rounded icon font with ONLY the icons the app uses (R21 AC10, design §13.2) and
// SELF-HOSTS it (v14.4, design §26.2): the subset (~30 kB) is downloaded from Google once, here, and saved as
// public/fonts/material-symbols-rounded-<hash>.woff2. The service worker precaches it with the app, so the
// installed app (iPhone especially) never needs fonts.googleapis.com / fonts.gstatic.com to draw an icon — when
// that cross-site font went missing, iOS showed the icon NAMES as text ("settings", "add") until a reload.
//
//   npm run icons            → new font file + the @font-face / preload between the icons:start / icons:end markers
//
// How it finds the names: every quoted 'snake_case' word and every <mat-icon>word</mat-icon> in src/app, kept
// only if it is a real Material Symbols name (Google's official codepoints list). Over-including a few words that
// happen to be icon names (e.g. 'search') costs bytes, never correctness. Run it after adding a new icon name.
// Dev-time only — needs internet for the codepoints list.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src', 'app');
const INDEX = path.join(root, 'src', 'index.html');
const FONT_DIR = path.join(root, 'public', 'fonts');
// Any current browser UA gets a woff2 (Safari 12+, Chrome, Edge and Firefox all read it).
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const CODEPOINTS =
  'https://raw.githubusercontent.com/google/material-design-icons/master/variablefont/' +
  'MaterialSymbolsRounded%5BFILL%2CGRAD%2Copsz%2Cwght%5D.codepoints';
// opsz 24, weight 400, grade 0; FILL 0..1 so the active nav item can show the filled icon.
const AXES = 'opsz,wght,FILL,GRAD@24,400,0..1,0';

const valid = new Set(
  (await (await fetch(CODEPOINTS)).text())
    .split('\n')
    .map((l) => l.split(' ')[0])
    .filter(Boolean),
);
if (valid.size < 1000) throw new Error(`Codepoints list looks wrong (${valid.size} names)`);

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|html)$/.test(e.name)) files.push(p);
  }
})(SRC);

const used = new Set();
const unknownInMatIcon = new Set();
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, ''); // examples in comments don't count
  for (const m of text.matchAll(/'([a-z0-9][a-z0-9_]*)'/g)) if (valid.has(m[1])) used.add(m[1]);
  // Static icon inputs in templates: icon="savings", fontIcon="add", emptyIcon="…"
  for (const m of text.matchAll(/\b\w*[iI]con="([a-z0-9_]+)"/g)) if (valid.has(m[1])) used.add(m[1]);
  if (!f.endsWith('.html')) continue; // <mat-icon> tags live in templates (TS comments may quote examples)
  // `<\/mat-icon\s*>`: Prettier sometimes wraps the closing tag as "</mat-icon\n  >" (e.g. icons with a badge).
  for (const m of text.matchAll(/<mat-icon[^>]*>\s*([a-z0-9_]+)\s*<\/mat-icon\s*>/g)) {
    if (valid.has(m[1])) used.add(m[1]);
    else unknownInMatIcon.add(`${m[1]}  (${path.relative(root, f)})`);
  }
}
if (unknownInMatIcon.size) {
  console.error('Not a Material Symbols name — rename these:\n  ' + [...unknownInMatIcon].join('\n  '));
  process.exit(1);
}

const names = [...used].sort(); // Google requires the list sorted
const href =
  `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:${AXES}` +
  `&icon_names=${names.join(',')}&display=block`;

// Google's CSS names the subset font file; download it and keep it in the app.
const css = await (await fetch(href, { headers: { 'user-agent': UA } })).text();
const fontUrl = css.match(/src:\s*url\((https:[^)]+)\)\s*format\('woff2'\)/)?.[1];
if (!fontUrl) throw new Error(`No woff2 in Google's CSS:\n${css.slice(0, 400)}`);
const fontRes = await fetch(fontUrl, { headers: { 'user-agent': UA } });
const font = Buffer.from(await fontRes.arrayBuffer());
if (!fontRes.ok || font.subarray(0, 4).toString('latin1') !== 'wOF2') {
  throw new Error(`Font download failed: HTTP ${fontRes.status}, ${font.length} bytes`);
}
// The hash in the name: a new icon set is a new URL, so no browser or service-worker cache serves the old one.
const hash = crypto.createHash('sha256').update(font).digest('hex').slice(0, 10);
const fileName = `material-symbols-rounded-${hash}.woff2`;
fs.mkdirSync(FONT_DIR, { recursive: true });
for (const old of fs.readdirSync(FONT_DIR)) {
  if (/^material-symbols-rounded-.*\.woff2$/.test(old) && old !== fileName) fs.unlinkSync(path.join(FONT_DIR, old));
}
fs.writeFileSync(path.join(FONT_DIR, fileName), font);

// Only the font file changes here; the .material-symbols-rounded class rules live in src/styles.scss.
const html = fs.readFileSync(INDEX, 'utf8');
const re = /(<!-- icons:start[^>]*-->)[\s\S]*?(<!-- icons:end -->)/;
if (!re.test(html)) throw new Error('icons:start / icons:end markers not found in index.html');
const eol = html.includes('\r\n') ? '\r\n' : '\n';
const block = [
  `<link rel="preload" href="/fonts/${fileName}" as="font" type="font/woff2" crossorigin />`,
  `<style>@font-face{font-family:'Material Symbols Rounded';font-style:normal;font-weight:400;font-display:block;` +
    `src:url(/fonts/${fileName}) format('woff2')}</style>`,
]
  .map((line) => `    ${line}${eol}`)
  .join('');
fs.writeFileSync(INDEX, html.replace(re, `$1${eol}${block}    $2`));
console.log(`${names.length} icons → public/fonts/${fileName} (${(font.length / 1024).toFixed(1)} kB) + index.html`);
