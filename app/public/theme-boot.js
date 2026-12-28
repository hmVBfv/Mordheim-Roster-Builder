/* Applies the saved theme before the first paint (a file, not inline code,
   so the Content Security Policy can forbid inline scripts). Mirrors
   src/theme/theme.ts. */
(function () {
  var choice = 'system-mordheim';
  try {
    var v = localStorage.getItem('mordheim-theme');
    if (v === 'parchment') v = 'codex'; // Parchment is gone; 'system' falls to the default
    if (['chronicle', 'ashes', 'codex', 'system-mordheim'].indexOf(v) >= 0) choice = v;
  } catch (e) { /* storage blocked */ }
  var light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  if (choice === 'system-mordheim') choice = light ? 'codex' : 'ashes';
  document.documentElement.setAttribute('data-theme', choice);
  // the browser's own bar, so it is right before the app has loaded (BAR_COLOURS in theme.ts)
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', { chronicle: '#16181a', ashes: '#14110f', codex: '#d4c096' }[choice]);
})();
