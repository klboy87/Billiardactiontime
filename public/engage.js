/* Keeps visitors on the site longer (Dec 2026):
   1. "Near you" box: upcoming tournaments in the visitor's own state (from their location, no permission
      needed) wherever a page has <div data-near-me>.
   2. Save button on tournament pages (<button data-save-t="ID">): saves to the same list the app uses (⭐ Saved).
   3. Time on site: how long each page is actually looked at, sent when the page is left or hidden, so the
      admin can see how long people stay and which pages they leave from. Nothing personal is sent. */
(function () {
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  if (window.top !== window.self) return;

  // ---------- 1. Near you ----------
  var nearPromise = null;
  function nearMe() {
    if (nearPromise) return nearPromise;
    var cached = sget('bat_near_me');
    if (cached) { try { nearPromise = Promise.resolve(JSON.parse(cached)); return nearPromise; } catch (e) {} }
    nearPromise = fetch('/api/near-me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : { state: null }; })
      .then(function (d) { sset('bat_near_me', JSON.stringify(d)); return d; }).catch(function () { return { state: null }; });
    return nearPromise;
  }
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function when(t) {
    var d = new Date(t.date + 'T12:00:00'), now = new Date(), today = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
    var day = t.date === today ? 'Tonight' : DAYS[d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate();
    if (t.time) { var p = t.time.split(':'), h = +p[0]; day += ' · ' + ((h % 12) || 12) + (p[1] && p[1] !== '00' ? ':' + p[1] : '') + (h < 12 ? 'am' : 'pm'); }
    return day;
  }
  function fillNearMe() {
    var boxes = document.querySelectorAll('[data-near-me]:not([data-near-done])');
    if (!boxes.length) return;
    nearMe().then(function (d) {
      boxes.forEach(function (box) {
        box.setAttribute('data-near-done', '1');
        if (!d || !d.state || !d.tournaments || !d.tournaments.length) { box.hidden = true; return; }
        box.hidden = false;
        box.innerHTML = '<div class="near-me">' +
          '<h2>📍 Pool tournaments near you in ' + esc(d.stateName) + '</h2>' +
          '<p class="muted">' + d.count + ' in the next 7 days' + (d.tonight ? ' · <b>' + d.tonight + ' tonight</b>' : '') + '</p>' +
          '<ul class="near-me-list">' + d.tournaments.map(function (t) {
            return '<li><a href="' + esc(t.path) + '"><b>' + esc(t.name) + '</b><span>' + esc(when(t)) + ' · ' + esc(t.venue) + ', ' + esc(t.city) + '</span></a></li>';
          }).join('') + '</ul>' +
          (d.results && d.results.length ? '<p class="near-me-res">🏆 Latest results: ' + d.results.map(function (r) { return '<a href="/tournament-results?state=' + esc(d.state) + '">' + esc(r.name) + (r.winner ? ' – won by ' + esc(r.winner) : '') + '</a>'; }).join(' · ') + '</p>' : '') +
          '<p class="near-me-links"><a class="btn btn-green btn-sm" href="' + esc(d.statePath) + '">All ' + esc(d.stateName) + ' tournaments →</a>' + (d.tonight ? ' <a class="btn btn-out btn-sm" href="' + esc(d.tonightPath) + '">Tonight</a>' : '') + '</p></div>';
      });
    });
  }
  window.batNearMe = fillNearMe;

  // ---------- 2. Save button on tournament pages ----------
  function savedList() { try { return JSON.parse(get('bat_saved') || '[]') || []; } catch (e) { return []; } }
  function paintSave(btn) {
    var on = savedList().some(function (t) { return String(t.id) === btn.getAttribute('data-save-t'); });
    btn.textContent = on ? '⭐ Saved' : '☆ Save';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  document.querySelectorAll('[data-save-t]').forEach(function (btn) {
    btn.hidden = false; paintSave(btn);
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-save-t'), list = savedList(), i = list.findIndex(function (t) { return String(t.id) === id; });
      if (i > -1) { list.splice(i, 1); set('bat_saved', JSON.stringify(list)); paintSave(btn); return; }
      btn.disabled = true;
      fetch('/api/tournaments/' + encodeURIComponent(id)).then(function (r) { return r.json(); }).then(function (j) {
        var t = j && (j.tournament || j);
        if (t && t.id != null) { list.unshift(t); set('bat_saved', JSON.stringify(list.slice(0, 100))); }
      }).catch(function () {}).then(function () {
        btn.disabled = false; paintSave(btn);
        var note = document.querySelector('.save-note');
        if (note && savedList().some(function (t) { return String(t.id) === id; })) note.hidden = false;
      });
    });
  });

  // ---------- 3. Time on site ----------
  function pageKey() {
    var h = location.hash;
    return (location.pathname + (h.indexOf('#/') === 0 ? h.split('?')[0] : '')).slice(0, 80);
  }
  var page = pageKey(), shownAt = document.visibilityState === 'visible' ? Date.now() : 0, acc = 0, viewSent = false;
  function send(ms, view, key) {
    if (ms < 500 && !view) return;
    var body = JSON.stringify({ page: key, ms: Math.round(ms), view: view });
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/engage', new Blob([body], { type: 'application/json' }))) return; } catch (e) {}
    try { fetch('/api/engage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
  }
  function flush() {
    if (shownAt) { acc += Date.now() - shownAt; shownAt = 0; }
    send(acc, !viewSent, page); viewSent = true; acc = 0;
  }
  // Count the view right away, then send time in pieces every 15 s while the page is on screen, so the
  // numbers don't depend on the last message getting out when the page closes.
  function start() { send(0, true, page); viewSent = true; }
  setInterval(function () {
    if (document.visibilityState !== 'visible' || !shownAt) return;
    var now = Date.now(); send(acc + now - shownAt, false, page); acc = 0; shownAt = now;
  }, 15000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush(); else shownAt = Date.now();
  });
  window.addEventListener('pagehide', flush);
  function routeChange() {   // the app changes pages without reloading
    var k = pageKey();
    if (k === page) return;
    flush(); page = k; viewSent = false; if (document.visibilityState === 'visible') shownAt = Date.now();
    start();
    setTimeout(fillNearMe, 50);
  }
  window.addEventListener('hashchange', routeChange);
  window.addEventListener('popstate', routeChange);
  window.addEventListener('bat:route', routeChange);

  start();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fillNearMe); else fillNearMe();
})();
