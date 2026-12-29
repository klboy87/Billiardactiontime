/* Home page fan vote, right under the email sign-up band: Prime Efren vs Joshua Filler.
   One vote per person (the server keeps the first vote); after voting, the results show instead of the buttons. */
(function () {
  var POLL = 'efren-vs-filler', KEY = 'bat_poll_' + POLL;
  if (window.top !== window.self) return;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function isHome() { return location.pathname === '/' && (location.hash === '' || location.hash === '#' || location.hash === '#/'); }
  var NAMES = { efren: 'Efren Reyes', filler: 'Joshua Filler' };
  var TOKEN = get('bat_poll_id');
  if (!TOKEN) { TOKEN = ''; var a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; for (var i = 0; i < 24; i++) TOKEN += a[Math.floor(Math.random() * a.length)]; set('bat_poll_id', TOKEN); }
  var css = '.bat-poll{margin:14px auto 0;max-width:1100px;padding:0 16px}.bat-poll-card{border-radius:16px;overflow:hidden;background:linear-gradient(90deg,#0b2a6b 0%,#0e1a33 50%,#6b0b13 100%);color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.25)}' +
    '.bat-poll-top{text-align:center;padding:14px 12px 4px;font:800 13px/1.2 system-ui,sans-serif;letter-spacing:.14em;color:#f2b632}' +
    '.bat-poll-h{text-align:center;margin:2px 10px 0;font:900 clamp(24px,5.4vw,40px)/1.05 "Barlow Condensed",Impact,sans-serif;text-transform:uppercase}' +
    '.bat-poll-h em{font-style:normal;color:#f2b632;padding:0 .2em}.bat-poll-sub{text-align:center;margin:6px 12px 12px;color:#d7deee;font-size:15px}' +
    '.bat-poll-sides{display:grid;grid-template-columns:1fr 1fr;gap:0}.bat-poll-side{padding:12px 14px 16px}.bat-poll-side.l{text-align:left}.bat-poll-side.r{text-align:right}' +
    '.bat-poll-name{font:900 clamp(22px,4.6vw,34px)/1 "Barlow Condensed",Impact,sans-serif;text-transform:uppercase}.bat-poll-side.l .bat-poll-name{color:#7fb3ff}.bat-poll-side.r .bat-poll-name{color:#ff7f86}' +
    '.bat-poll-nick{font-size:13px;color:#d7deee;margin:3px 0 8px;font-style:italic}.bat-poll-side ul{list-style:none;margin:0;padding:0;font-size:14px;line-height:1.55}.bat-poll-side li b{color:#f2b632}' +
    '.bat-poll-q{text-align:center;padding:4px 12px 2px;font:900 clamp(26px,6vw,44px)/1 "Barlow Condensed",Impact,sans-serif;color:#f2b632;text-transform:uppercase}' +
    '.bat-poll-btns{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px 14px 16px}.bat-poll-btns button{border:0;border-radius:12px;padding:14px 10px;font:800 17px system-ui,sans-serif;color:#fff;cursor:pointer;min-height:52px}' +
    '.bat-poll-btns .l{background:#1d5fd6}.bat-poll-btns .r{background:#c8202f}.bat-poll-btns button:disabled{opacity:.6;cursor:default}.bat-poll-btns button:focus-visible{outline:3px solid #f2b632;outline-offset:2px}' +
    '.bat-poll-thanks{text-align:center;margin:6px 14px 4px;font:800 18px system-ui,sans-serif;color:#fff}.bat-poll-res{padding:10px 14px 16px}.bat-poll-bar{display:flex;height:44px;border-radius:12px;overflow:hidden;font:800 16px system-ui,sans-serif}.bat-poll-bar div{display:flex;align-items:center;padding:0 12px;min-width:3.5em;white-space:nowrap;transition:width .6s}' +
    '.bat-poll-bar .l{background:#1d5fd6}.bat-poll-bar .r{background:#c8202f;justify-content:flex-end}.bat-poll-note{text-align:center;margin:8px 0 0;font-size:14px;color:#d7deee}.bat-poll-err{text-align:center;color:#ffd0d0;font-size:14px;margin:0 0 10px}';
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var box, state = null;
  function results(st) {
    var t = st.total || 0, e = t ? Math.round(100 * st.counts.efren / t) : 50, f = t ? 100 - e : 50;
    return '<p class="bat-poll-thanks">' + (st.already ? '✅ You already voted. Thanks for your vote!' : '✅ Thanks for your vote!') + (st.mine ? ' You picked <b>' + esc(NAMES[st.mine]) + '</b>.' : '') + '</p><p class="bat-poll-note" style="margin:0 0 8px">Here is how everyone has voted:</p><div class="bat-poll-res" style="padding-top:0"><div class="bat-poll-bar" role="img" aria-label="Efren Reyes ' + e + '%, Joshua Filler ' + f + '%">' +
      '<div class="l" style="width:' + e + '%">' + e + '%</div><div class="r" style="width:' + f + '%">' + f + '%</div></div>' +
      '<p class="bat-poll-note">' + t + ' vote' + (t === 1 ? '' : 's') + ' so far. Share it with your pool friends!</p></div>';
  }
  function paint(err) {
    if (!box) return;
    var voted = state && state.mine;
    box.querySelector('.bat-poll-act').innerHTML = voted ? results(state)
      : (err ? '<p class="bat-poll-err">' + esc(err) + '</p>' : '') + '<div class="bat-poll-btns"><button type="button" class="l" data-c="efren">🇵🇭 Efren Reyes</button><button type="button" class="r" data-c="filler">Joshua Filler 🇩🇪</button></div>';
  }
  function build() {
    if (!isHome()) { if (box) box.hidden = true; return; }
    if (box) { box.hidden = false; return; }
    var main = document.querySelector('main#app'); if (!main) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    box = document.createElement('section'); box.className = 'bat-poll'; box.setAttribute('aria-labelledby', 'batPollH');
    box.innerHTML = '<div class="bat-poll-card"><div class="bat-poll-top">🗳️ BILLIARD ACTION TIME FAN VOTE</div>' +
      '<h2 class="bat-poll-h" id="batPollH">Prime Efren <em>vs</em> Joshua Filler</h2>' +
      '<p class="bat-poll-sub">Race to 100. Both in their prime.</p>' +
      '<div class="bat-poll-sides"><div class="bat-poll-side l"><div class="bat-poll-name">🇵🇭 Efren Reyes</div><div class="bat-poll-nick">"The Magician"</div><ul>' +
      '<li><b>1999</b> World 9-Ball Champion</li><li><b>1994</b> US Open 9-Ball Champion</li><li><b>2003</b> BCA Hall of Fame</li></ul></div>' +
      '<div class="bat-poll-side r"><div class="bat-poll-name">🇩🇪 Joshua Filler</div><div class="bat-poll-nick">"The Killer"</div><ul>' +
      '<li>World 9-Ball Champion <b>2018</b></li><li>US Open 9-Ball Champion <b>2019</b></li><li>UK Open Champion <b>2022</b></li></ul></div></div>' +
      '<div class="bat-poll-q">Who wins?</div><div class="bat-poll-act"></div></div>';
    var band = document.querySelector('.sub-band');
    if (band && band.parentNode === main.parentNode) band.parentNode.insertBefore(box, band.nextSibling); else main.parentNode.insertBefore(box, main);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-c]'); if (!b) return;
      box.querySelectorAll('.bat-poll-btns button').forEach(function (x) { x.disabled = true; });
      fetch('/api/poll/' + POLL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice: b.getAttribute('data-c'), token: TOKEN }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); return j; }); })
        .then(function (j) { state = j; set(KEY, j.mine || b.getAttribute('data-c')); paint(); })
        .catch(function (x) { paint(x.message); });
    });
    var saved = get(KEY); if (saved) state = { mine: saved, already: true, counts: { efren: 0, filler: 0 }, total: 0 };
    paint();
    fetch('/api/poll/' + POLL + '?t=' + encodeURIComponent(TOKEN)).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.counts) { if (!j.mine && saved) j.mine = saved; if (j.mine) j.already = true; state = j; if (j.mine) set(KEY, j.mine); paint(); }
    }).catch(function () {});
  }
  function start() { build(); window.addEventListener('hashchange', build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
