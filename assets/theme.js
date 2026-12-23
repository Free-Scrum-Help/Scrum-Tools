// Light and dark mode for every tool. Loaded in <head> so the page never flashes the wrong colours.
// Follows the device setting until someone uses the switch, then remembers their choice for all tools.
(function () {
  const KEY = 'toolkitTheme', root = document.documentElement;
  const device = matchMedia('(prefers-color-scheme: light)');
  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const wanted = () => (['light', 'dark'].includes(saved()) ? saved() : device.matches ? 'light' : 'dark');
  let button;

  function apply(mode) {
    root.dataset.theme = mode;
    if (!button) return;
    const other = mode === 'light' ? 'dark' : 'light';
    button.textContent = other === 'light' ? '☀️ Light' : '🌙 Dark';
    button.setAttribute('aria-label', `Switch to ${other} mode`);
  }
  apply(wanted());

  device.addEventListener('change', () => apply(wanted()));
  addEventListener('storage', (e) => { if (e.key === KEY) apply(wanted()); }); // other open tabs follow
  addEventListener('beforeprint', () => apply('light'));                       // never print a dark page
  addEventListener('afterprint', () => apply(wanted()));

  document.addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = `
      .tk-theme{flex-shrink:0;font:600 .78rem/1 "IBM Plex Sans",system-ui,sans-serif;white-space:nowrap;cursor:pointer;padding:8px 12px;border-radius:8px;
        color:inherit;background:rgb(var(--fg,255 255 255) / .06);border:1px solid rgb(var(--fg,255 255 255) / .18)}
      .tk-theme:hover{background:rgb(var(--fg,255 255 255) / .13)}
      .tk-theme:focus-visible{outline:2px solid var(--orange,#FF9147);outline-offset:2px}
      @media print{.tk-theme{display:none!important}}`;
    document.head.append(css);
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'tk-theme';
    button.onclick = () => {
      const next = root.dataset.theme === 'light' ? 'dark' : 'light';
      try { localStorage.setItem(KEY, next); } catch { /* works for this page only */ }
      apply(next);
    };
    (document.querySelector('.header-actions, .hdr-right, .topbar') || document.querySelector('.header-inner') || document.body).append(button);
    apply(root.dataset.theme);
  });
})();
