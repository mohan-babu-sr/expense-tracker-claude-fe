// Applies the saved light / dark choice before the app starts, so the page never flashes the wrong theme (R11).
// A file, not an inline <script>: the Content-Security-Policy allows only the app's own scripts (v13.3, SEC-API-001).
try {
  var t = JSON.parse(localStorage.getItem('expense-tracker.settings') || '{}').theme;
  if (t === 'light' || t === 'dark') {
    document.documentElement.setAttribute('data-theme', t);
    var ms = document.querySelectorAll('meta[name="theme-color"]'), c, i;
    for (i = 0; i < ms.length; i++) if (ms[i].media.indexOf(t) >= 0) c = ms[i].content;
    for (i = 0; i < ms.length; i++) { ms[i].setAttribute('data-own', ms[i].content); if (c) ms[i].content = c; }
  }
} catch (e) {}
