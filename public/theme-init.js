// Apply stored appearance before first paint so theme changes do not flash.
// Kept as an external same-origin script so the production CSP can stay at script-src 'self'.
(function () {
  try {
    var raw = localStorage.getItem('pulsegrid.preferences.v1');
    if (!raw) return;
    var prefs = JSON.parse(raw);
    var theme = prefs.theme === 'light' || prefs.theme === 'dark' ? prefs.theme : null;
    if (prefs.theme === 'system') {
      theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    if (theme) document.documentElement.dataset.theme = theme;
    if (typeof prefs.accent === 'string') document.documentElement.dataset.accent = prefs.accent;
    if (prefs.density === 'compact') document.documentElement.dataset.density = 'compact';
  } catch {
    // Corrupt local preferences are handled by the application after boot.
  }
})();
