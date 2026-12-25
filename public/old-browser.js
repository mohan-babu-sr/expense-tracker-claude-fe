// v19.9 (R107, design §66): a browser older than Safari / iOS 17.5, Chrome 123 or Firefox 120 can't show the app's colours
// (light-dark()), so every page would be broken. It gets one plain page saying how to update instead.
// Old browsers must be able to read this file: var, no arrow functions, no template strings. A file, not inline, for the CSP.
(function () {
  if (window.CSS && CSS.supports && CSS.supports('color', 'light-dark(#000, #fff)')) return;

  var ua = navigator.userAgent;
  // An iPad says it is a Mac; only the touch screen gives it away.
  var iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var iPhone = /iPhone|iPod/.test(ua);
  var words;
  if (iPhone || iPad) {
    var device = iPad ? 'iPad' : 'iPhone';
    words = [
      'Please update your ' + device,
      'ExpenseTracker needs ' + (iPad ? 'iPadOS' : 'iOS') + ' 17.5 or newer.',
      ['Open Settings › General › Software Update.', 'Install the update, then open ExpenseTracker again.'],
      'No update offered? This ' + device + ' is too old for the app. Sign in on another phone or a computer.',
    ];
  } else if (/Android/.test(ua)) {
    words = [
      'Please update your browser',
      'ExpenseTracker needs Chrome 123 or newer.',
      ['Open the Play Store and search for Chrome.', 'Tap Update, then open ExpenseTracker again.'],
      'No update offered? Sign in on another phone or a computer.',
    ];
  } else {
    words = [
      'Please update your browser',
      'ExpenseTracker needs Chrome or Edge 123, Safari 17.5 or Firefox 120, or newer.',
      ['Open your browser’s menu › Help › About. It looks for an update.', 'Restart the browser, then open ExpenseTracker again.'],
      'No update offered? Try another browser, or sign in on your phone.',
    ];
  }

  var add = function (parent, tag, text) {
    var el = document.createElement(tag);
    if (text) el.appendChild(document.createTextNode(text));
    parent.appendChild(el);
    return el;
  };

  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'old-browser.css';
  document.head.appendChild(css);

  var show = function () {
    var page = document.createElement('div');
    page.className = 'old-browser';
    page.setAttribute('role', 'alertdialog');
    page.setAttribute('aria-modal', 'true');
    page.setAttribute('aria-labelledby', 'old-browser-title');
    page.setAttribute('aria-describedby', 'old-browser-text');
    page.tabIndex = -1;
    var card = add(page, 'div');
    card.className = 'old-browser__card';
    var logo = add(card, 'img');
    logo.src = 'icons/icon-192.png';
    logo.alt = '';
    add(card, 'h1', words[0]).id = 'old-browser-title';
    add(card, 'p', words[1]).id = 'old-browser-text';
    var steps = add(card, 'ol');
    for (var i = 0; i < words[2].length; i++) add(steps, 'li', words[2][i]);
    add(card, 'p', words[3]);
    add(card, 'p', 'Everything you saved is safe.').className = 'old-browser__safe';
    document.body.appendChild(page);
    // The app behind it still starts, but can't be seen, tapped or read out.
    document.documentElement.className += ' old-browser-on';
    page.focus();
  };
  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show);
})();
