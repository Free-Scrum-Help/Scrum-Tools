// Settings shared by every tool. Fill these in, then commit.
const TIP_URL = '';      // e.g. 'https://ko-fi.com/yourname'. Empty = no tip link anywhere.
const COUNTER_CODE = ''; // your GoatCounter code, e.g. 'scrumtoolkit'. Empty = nothing is counted.

(function () {
  const page = location.pathname.split('/').pop().replace('.html', '') || 'home';
  const live = COUNTER_CODE && /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  // Sends a page or event name and which site the visitor came from. Never what they typed,
  // never the part of the address after '#', which is where shared plans live.
  function count(name, isEvent) {
    if (!live) return;
    let from = new URLSearchParams(location.search).get('utm_source') || '';
    if (!from) { try { from = new URL(document.referrer).hostname; } catch { /* came direct */ } }
    if (from === location.hostname) from = '';
    const q = new URLSearchParams({ p: isEvent ? name : '/' + name, r: from, rnd: Math.random().toString(36).slice(2) });
    if (isEvent) q.set('e', 'true');
    new Image().src = `https://${COUNTER_CODE}.goatcounter.com/count?${q}`;
  }

  // Shown once, after a tool has just been useful. Never on arrival.
  function thanks() {
    if (!TIP_URL) return;
    try { if (localStorage.getItem('toolkitThanked')) return; localStorage.setItem('toolkitThanked', '1'); } catch { return; }
    const bar = document.createElement('div');
    bar.className = 'tk-thanks';
    bar.innerHTML = '<span>Did this save you some time?</span><a target="_blank" rel="noopener">Leave a tip</a><button type="button" aria-label="Close">✕</button>';
    bar.querySelector('a').href = TIP_URL;
    bar.querySelector('button').onclick = () => bar.remove();
    document.body.append(bar);
  }

  window.Toolkit = { count: (name) => count(name, true), thanks };

  function footer() {
    const css = document.createElement('style');
    css.textContent = `
      .tk-foot{position:relative;z-index:1;max-width:1280px;margin:0 auto;padding:22px 24px 34px;font-size:.8rem;line-height:1.7;color:rgb(var(--ink,240 244 255) / .74)}
      .tk-foot a,.tk-thanks a{color:var(--tip,#FF9147);font-weight:600}
      .tk-foot span{margin-right:18px}
      .tk-thanks{position:fixed;right:16px;bottom:16px;z-index:9000;display:flex;align-items:center;gap:14px;max-width:calc(100vw - 32px);
        padding:12px 16px;border-radius:10px;background:var(--navy-700,var(--navy-card,#0F1F38));border:1px solid var(--orange,#FF9147);color:rgb(var(--ink,240 244 255));box-shadow:0 8px 30px rgb(0 0 0 / .25);font-size:.88rem}
      .tk-thanks button{background:none;border:0;color:inherit;font-size:1rem;cursor:pointer;padding:4px}
      @media print{.tk-foot,.tk-thanks{display:none!important}}`;
    document.head.append(css);
    const f = document.createElement('footer');
    f.className = 'tk-foot';
    f.innerHTML = (page === 'home' || page === 'index' ? '' : '<span><a href="index.html">All free tools</a></span>')
      + (TIP_URL ? '<span><a class="tip" target="_blank" rel="noopener">Leave a tip</a></span>' : '')
      + `<span>What you enter stays in this browser.${COUNTER_CODE ? ' Visits are counted, without cookies.' : ''}</span>`;
    const tip = f.querySelector('.tip');
    if (tip) tip.href = TIP_URL;
    document.body.append(f);
  }

  footer();

  // Side panels sit just below the header, whatever height it wraps to (see assets/frame.css)
  const bar = document.querySelector('.tk-bar');
  if (bar) {
    const measure = () => document.documentElement.style.setProperty('--bar-h', (getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0) + 'px');
    measure();
    new ResizeObserver(measure).observe(bar);
    addEventListener('resize', measure);
  }
  count(page === 'index' ? 'home' : page, false);
})();
