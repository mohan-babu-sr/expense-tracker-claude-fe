// Applies the saved light / dark choice before the app starts, so the page never flashes the wrong theme (R11).
// v14.0 (R47 AC3): the same for text size and density, so the page never jumps after it has loaded.
// v16.0 (R65 AC3): and for the colour theme (Mint = no attribute), so the accent never flashes.
// v24.1 (R120 AC2): the status bar gets the page's colour; Ocean and Violet became Lake and Plum. Same lists in settings.service.ts.
// A file, not an inline <script>: the Content-Security-Policy allows only the app's own scripts (v13.3, SEC-API-001).
try {
  var s = JSON.parse(localStorage.getItem('expense-tracker.settings') || '{}');
  if (['small', 'large', 'larger'].indexOf(s.textSize) >= 0) document.documentElement.setAttribute('data-text-size', s.textSize);
  if (s.density === 'compact') document.documentElement.setAttribute('data-density', 'compact');
  var p = { ocean: 'lake', violet: 'plum' }[s.palette] || s.palette, t = s.theme, own = t === 'light' || t === 'dark';
  var bg = { mint: '#dcede6', lake: '#dae8f2', plum: '#f1e3ee' }; // dark: one soft black for all (v26.0, R124)
  if (p === 'lake' || p === 'plum') document.documentElement.setAttribute('data-palette', p);
  else p = 'mint';
  if (own) document.documentElement.setAttribute('data-theme', t);
  var ms = document.querySelectorAll('meta[name="theme-color"]'), i;
  for (i = 0; i < ms.length; i++) ms[i].content = (own ? t : ms[i].media).indexOf('dark') >= 0 ? '#0e0f11' : bg[p];
} catch (e) {}
