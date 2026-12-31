/* 2026 Year in Review pop-up: a one-time-at-a-time ad for the PDF. No price here (owner, Dec 31, 2026): people see it on the sales page.
   - Shows after a visitor has been on the site about 25 seconds (or scrolled half a page after 8 seconds),
     at most once every 2 days per visitor. Never on the store, checkout, download or admin pages.
   - Waits while the email sign-up pop-up is open, so the two never stack.
   - Never shows again for someone who reached the thank-you page (they bought it).
   - Counts how often it is shown, clicked and closed (admin: "Year in Review"); nothing personal is sent. */
(function () {
  // The page a click came from. The site's app pages share the home address and differ after '#'
  // (e.g. /#/search), so those are reported separately: only '/' with no app page counts as the home page.
  function pageName() {
    var h = location.hash || '';
    if (h.indexOf('#/') === 0 && h.length > 2) return ('/#' + h.slice(1).split('?')[0]).slice(0, 120);
    return location.pathname.slice(0, 120) || '/';
  }
  if (window.top !== window.self) return;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  var p = location.pathname;
  if (/^\/year-in-review\/thanks/.test(p)) { set('bat_yir_bought', '1'); return; }
  if (/^\/(year-in-review|download|admin|embed|print|go\/|e\/)/.test(p)) return;
  var KEY = 'bat_yir_pop', GAP = 2 * 864e5, WAIT = 25000, SCROLL_WAIT = 8000;
  function blocked() {
    if (get('bat_yir_bought') || /^#\/admin/.test(location.hash)) return true;
    var last = Number(get(KEY)) || 0;
    return Date.now() - last < GAP;
  }
  if (blocked()) return;
  var start = Number(sget('bat_yir_start')) || Date.now();
  sset('bat_yir_start', String(start));

  function beacon(kind) {
    var body = JSON.stringify({ kind: kind, page: pageName() });
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return; } catch (e) {}
    try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
  }
  var CSS = '.yirp-bg{position:fixed;inset:0;background:rgba(5,10,22,.62);z-index:9998;display:flex;align-items:center;justify-content:center;padding:16px}' +
    '.yirp{position:relative;width:100%;max-width:460px;background:#0e1a33;color:#fff;border-radius:16px;border-top:6px solid #f2b632;padding:26px 24px 22px;box-shadow:0 30px 80px rgba(0,0,0,.45);font-family:Barlow,Arial,sans-serif;text-align:center;animation:yirpIn .25s ease-out}' +
    '@keyframes yirpIn{from{transform:translateY(16px);opacity:0}to{transform:none;opacity:1}}' +
    '.yirp-x{position:absolute;top:8px;right:8px;width:44px;height:44px;border:0;background:none;color:#cdd5e6;font-size:28px;line-height:1;cursor:pointer;border-radius:8px}.yirp-x:hover{color:#fff}' +
    '.yirp-pics{display:flex;justify-content:center;margin:4px 0 14px}.yirp-pics img{width:78px;height:101px;object-fit:cover;border-radius:4px;border:2px solid #fff;margin-left:-18px;transform:rotate(-5deg);box-shadow:0 6px 16px rgba(0,0,0,.35)}.yirp-pics img:first-child{margin-left:0}.yirp-pics img:nth-child(2){transform:translateY(-8px);z-index:1}.yirp-pics img:nth-child(3){transform:rotate(5deg)}' +
    '.yirp-k{display:block;font-weight:700;font-size:13px;color:#f2b632;letter-spacing:.02em}' +
    '.yirp-h{display:block;font:800 32px/1.02 "Barlow Condensed","Arial Narrow",Arial,sans-serif;text-transform:uppercase;margin:6px 0 8px}' +
    '.yirp-p{margin:0 0 6px;color:#cdd5e6;font-size:16px;line-height:1.45}' +
    '.yirp-price{display:block;font:800 24px/1.1 "Barlow Condensed",Arial,sans-serif;margin:12px 0 14px}.yirp-price small{font:500 14px Barlow,Arial,sans-serif;color:#cdd5e6;margin-left:6px}' +
    '.yirp-go{display:flex;align-items:center;justify-content:center;min-height:54px;border-radius:10px;background:#1e7b3f;color:#fff;font-weight:700;font-size:18px;text-decoration:none}.yirp-go:hover{background:#17652f}' +
    '.yirp-no{margin-top:10px;background:none;border:0;color:#a6afc2;font:14px Barlow,Arial,sans-serif;text-decoration:underline;cursor:pointer;min-height:40px;padding:0 10px}' +
    '.yirp a:focus-visible,.yirp button:focus-visible{outline:3px solid #f2b632;outline-offset:2px}' +
    '@media(max-width:520px){.yirp-bg{align-items:flex-end;padding:0}.yirp{border-radius:16px 16px 0 0;padding-bottom:calc(18px + env(safe-area-inset-bottom,0px))}.yirp-h{font-size:28px}}' +
    '@media(prefers-reduced-motion:reduce){.yirp{animation:none}}';

  var shown = false, timer = null;
  function show() {
    if (shown || blocked() || document.querySelector('.yirp-bg')) return;
    // the email sign-up pop-up (or any other dialog) is open: try again shortly
    if (document.querySelector('.email-pop, [role="dialog"][aria-modal="true"]')) { timer = setTimeout(show, 8000); return; }
    shown = true; set(KEY, String(Date.now()));
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var prev = document.activeElement;
    var bg = document.createElement('div'); bg.className = 'yirp-bg';
    bg.innerHTML = '<div class="yirp" role="dialog" aria-modal="true" aria-labelledby="yirpH">' +
      '<button type="button" class="yirp-x" aria-label="Close">×</button>' +
      '<div class="yirp-pics" aria-hidden="true"><img src="/img/yir/lock31.jpg" alt="" width="78" height="101"><img src="/img/yir/lock42.jpg" alt="" width="78" height="101"><img src="/img/yir/lock48.jpg" alt="" width="78" height="101"></div>' +
      '<span class="yirp-k">🔒 New · The Weekly Rack 2026 Year in Review</span>' +
      '<span class="yirp-h" id="yirpH">50 pages, locked until you\'re in</span>' +
      '<p class="yirp-p">The whole 2026 pool season in one digital magazine: world titles, upsets, hill-hill finals and the local tours.</p>' +
      '<span class="yirp-price">📱 Instant download<small>for your phone or computer</small></span>' +
      '<a class="yirp-go" href="/year-in-review?utm_source=site&amp;utm_medium=popup&amp;utm_campaign=yir2026">Unlock all 50 pages →</a>' +
      '<button type="button" class="yirp-no">No thanks</button></div>';
    document.body.appendChild(bg);
    beacon('yir-popup-view');
    function close(how) {
      if (!bg.parentNode) return;
      bg.remove(); document.removeEventListener('keydown', onKey);
      if (how) beacon('yir-popup-close');
      try { if (prev && prev.focus) prev.focus(); } catch (e) {}
    }
    function onKey(e) {
      if (e.key === 'Escape') close(true);
      if (e.key === 'Tab') {   // keep keyboard focus inside the pop-up
        var f = bg.querySelectorAll('a,button'), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    bg.addEventListener('click', function (e) { if (e.target === bg) close(true); });
    bg.querySelector('.yirp-x').addEventListener('click', function () { close(true); });
    bg.querySelector('.yirp-no').addEventListener('click', function () { close(true); });
    bg.querySelector('.yirp-go').addEventListener('click', function () { beacon('yir-popup'); });
    bg.querySelector('.yirp-go').focus();
  }
  function arm() {
    var elapsed = Date.now() - start;
    timer = setTimeout(show, Math.max(1500, WAIT - elapsed));
    window.addEventListener('scroll', function onScroll() {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0 && window.scrollY / h > 0.5 && Date.now() - start > SCROLL_WAIT) { window.removeEventListener('scroll', onScroll); clearTimeout(timer); show(); }
    }, { passive: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm); else arm();
})();
