/* Applies the saved theme before the first paint (a file, not inline code,
   so the Content Security Policy can forbid inline scripts). Mirrors
   src/theme/theme.ts. */
(function () {
  var choice = 'chronicle';
  try {
    var v = localStorage.getItem('mordheim-theme');
    if (['chronicle', 'parchment', 'ashes', 'codex', 'system', 'system-mordheim'].indexOf(v) >= 0) choice = v;
  } catch (e) { /* storage blocked */ }
  var light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  if (choice === 'system') choice = light ? 'parchment' : 'chronicle';
  if (choice === 'system-mordheim') choice = light ? 'codex' : 'ashes';
  document.documentElement.setAttribute('data-theme', choice);
})();
