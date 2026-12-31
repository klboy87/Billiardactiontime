/* 2026 Year in Review banner: a clickable ad for the PDF on every page (no price: it shows on the sales page).
   Home page: right before the Shot Line box. Other pages: at the top of the page content.
   Not shown on the store pages themselves, downloads or the admin. Clicks are counted
   (admin dashboard: "Year in Review"); nothing personal is sent. */
(function () {
  // The page a click came from. The site's app pages share the home address and differ after '#'
  // (e.g. /#/search), so those are reported separately: only '/' with no app page counts as the home page.
  function pageName() {
    var h = location.hash || '';
    if (h.indexOf('#/') === 0 && h.length > 2) return ('/#' + h.slice(1).split('?')[0]).slice(0, 120);
    return location.pathname.slice(0, 120) || '/';
  }
  if (window.top !== window.self) return;
  var path = location.pathname;
  function skip() { return /^\/(year-in-review|download|admin|go\/|e\/)/.test(location.pathname) || /^#\/admin/.test(location.hash); }
  if (skip() && !/^#\/admin/.test(location.hash)) return;
  var CSS = '.yirb{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:18px;align-items:center;margin:14px 0;padding:14px 18px;background:#0e1a33;color:#fff;border-radius:14px;border-top:4px solid #f2b632;text-decoration:none;box-shadow:0 8px 24px rgba(14,26,51,.18);transition:transform .15s ease,box-shadow .15s ease}' +
    '.yirb:hover{transform:translateY(-2px);box-shadow:0 12px 30px rgba(14,26,51,.28)}.yirb:focus-visible{outline:3px solid #f2b632;outline-offset:3px}' +
    '.yirb-pics{display:flex;align-items:center}.yirb-pics img{width:52px;height:67px;object-fit:cover;border-radius:3px;border:2px solid #fff;margin-left:-14px;transform:rotate(-4deg)}.yirb-pics img:first-child{margin-left:0}.yirb-pics img:nth-child(2){transform:translateY(-4px)}.yirb-pics img:nth-child(3){transform:rotate(4deg)}' +
    '.yirb-k,.yirb-h,.yirb-p{display:block}.yirb-k{font:700 13px Barlow,Arial,sans-serif;color:#f2b632;letter-spacing:.02em}' +
    '.yirb-h{font:800 clamp(20px,2.6vw,28px)/1.05 "Barlow Condensed","Arial Narrow",Arial,sans-serif;text-transform:uppercase;margin:3px 0 4px;color:#fff}' +
    '.yirb-p{font:15px/1.4 Barlow,Arial,sans-serif;color:#cdd5e6;margin:0}' +
    '.yirb-btn{display:inline-flex;align-items:center;gap:6px;min-height:46px;padding:10px 18px;border-radius:10px;background:#1e7b3f;color:#fff;font:700 16px Barlow,Arial,sans-serif;white-space:nowrap}' +
    '.yirb:hover .yirb-btn{background:#17652f}' +
    '@media(max-width:640px){.yirb{grid-template-columns:auto minmax(0,1fr);gap:12px;padding:12px 14px}.yirb-btn{grid-column:1/-1;justify-content:center}.yirb-pics img{width:40px;height:52px}}' +
    '@media(prefers-reduced-motion:reduce){.yirb{transition:none}.yirb:hover{transform:none}}';
  function el() {
    var a = document.createElement('a');
    a.className = 'yirb'; a.setAttribute('data-yirb', '');
    a.href = '/year-in-review?utm_source=site&utm_medium=banner&utm_campaign=yir2026';
    a.innerHTML = '<span class="yirb-pics" aria-hidden="true"><img src="/img/yir/lock31.jpg" alt="" width="52" height="67" loading="lazy"><img src="/img/yir/lock42.jpg" alt="" width="52" height="67" loading="lazy"><img src="/img/yir/lock48.jpg" alt="" width="52" height="67" loading="lazy"></span>' +
      '<span><span class="yirb-k">🔒 New · The Weekly Rack 2026 Year in Review</span><span class="yirb-h" role="heading" aria-level="2">50 pages, locked until you\'re in</span>' +
      '<span class="yirb-p">The whole 2026 pool season in one digital magazine. Instant download.</span></span>' +
      '<span class="yirb-btn">Unlock all 50 pages →</span>';
    a.addEventListener('click', function () {
      var body = JSON.stringify({ kind: 'yir-banner', page: pageName() });
      try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return; } catch (e) {}
      try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
    });
    return a;
  }
  function place() {
    var have = document.querySelector('[data-yirb]');
    if (skip()) { if (have) have.remove(); return; }
    var app = document.getElementById('app');
    if (app) {   // the site's browser app (home page and app pages): it redraws #app on each page
      var sl = app.querySelector('.sl-home');
      if (sl) { if (!have || have.nextElementSibling !== sl) sl.parentNode.insertBefore(have || el(), sl); return; }
      if (!have || !app.contains(have)) { if (have) have.remove(); if (app.firstElementChild) app.insertBefore(el(), app.firstElementChild); }
      return;
    }
    var main = document.getElementById('main');
    if (main && !have) main.insertBefore(el(), main.firstChild);
  }
  function start() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    place();
    var app = document.getElementById('app');
    if (app && window.MutationObserver) {
      var busy = false;
      new MutationObserver(function () { if (busy) return; busy = true; setTimeout(function () { busy = false; place(); }, 50); }).observe(app, { childList: true });
    }
    window.addEventListener('hashchange', place);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
