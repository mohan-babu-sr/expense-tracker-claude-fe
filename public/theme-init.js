// Applies the saved light / dark choice before the app starts, so the page never flashes the wrong theme (R11).
// v14.0 (R47 AC3): the same for text size and density, so the page never jumps after it has loaded.
// A file, not an inline <script>: the Content-Security-Policy allows only the app's own scripts (v13.3, SEC-API-001).
try {
  var s = JSON.parse(localStorage.getItem('expense-tracker.settings') || '{}');
  if (['small', 'large', 'larger'].indexOf(s.textSize) >= 0) document.documentElement.setAttribute('data-text-size', s.textSize);
  if (s.density === 'compact') document.documentElement.setAttribute('data-density', 'compact');
  var t = s.theme;
  if (t === 'light' || t === 'dark') {
    document.documentElement.setAttribute('data-theme', t);
    var ms = document.querySelectorAll('meta[name="theme-color"]'), c, i;
    for (i = 0; i < ms.length; i++) if (ms[i].media.indexOf(t) >= 0) c = ms[i].content;
    for (i = 0; i < ms.length; i++) { ms[i].setAttribute('data-own', ms[i].content); if (c) ms[i].content = c; }
  }
} catch (e) {}
