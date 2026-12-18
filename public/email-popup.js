/* Site-wide email sign-up pop-up (every page). Owner rules (Dec 6 and Dec 11, 2026):
   - First ask: about 15 seconds after a page opens.
   - If they say no (No thanks or X), ask ONE more time once they have been on the site about 2 minutes
     (time counted across pages in this visit).
   - If they say no the second time too, don't ask again for 3 days (one flag for the whole site).
   - Only "No thanks" or the X closes it (no tap-outside, no Escape).
   - Never shown to anyone signed up on this device, or anyone who arrived from one of our emails. */
(function () {
  var KEY_CLOSED = 'bat_popup_closed', KEY_SUB = 'bat_subscribed', KEY_NO = 'bat_popup_no', SNOOZE = 3 * 864e5, FIRST = 15000, SECOND = 120000;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  // People who click through from our newsletter are already subscribers.
  if (/[?&]utm_source=newsletter\b/.test(location.search)) set(KEY_SUB, '1');
  if (window.top !== window.self) return;                       // embedded widgets on other sites
  if (/^\/(admin|embed|print)\b/.test(location.pathname)) return;

  function blocked() {
    if (get(KEY_SUB)) return true;
    return Date.now() - Number(get(KEY_CLOSED) || 0) < SNOOZE;
  }
  if (blocked()) return;
  // When this visit started (kept across pages until the browser tab is closed).
  var start = Number(sget('bat_visit_start')) || Date.now();
  sset('bat_visit_start', String(start));
  // First ask 15 s after this page opens; after one "no", the second ask waits until ~2 min on the site.
  var DELAY = get(KEY_NO) === '1' ? Math.max(FIRST, SECOND - (Date.now() - start)) : FIRST;

  function show() {
    if (blocked() || document.querySelector('.email-pop')) return;   // re-check: they may have signed up or closed it elsewhere meanwhile
    var wrap = document.createElement('div');
    wrap.className = 'email-pop';
    wrap.innerHTML = '<div class="email-pop-box" role="dialog" aria-modal="true" aria-labelledby="emailPopTitle">' +
      '<button type="button" class="email-pop-x" aria-label="Close">×</button>' +
      '<div class="email-pop-ic">🎱</div>' +
      '<h2 id="emailPopTitle">Want more pool?</h2>' +
      '<p class="muted">Sign up for free email notifications: more tournaments near you, live stream alerts and the latest results. Unsubscribe any time.</p>' +
      '<form class="email-pop-form"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-green" type="submit">Sign me up</button></form>' +
      '<p class="email-pop-msg" aria-live="polite"></p>' +
      '<button type="button" class="email-pop-no">No thanks</button>' +
      '<p class="email-pop-fine">Subscribe and this pop-up won’t show again.</p>' +
      '</div>';
    document.body.appendChild(wrap);

    var close = function () {
      if (!get(KEY_SUB)) {
        if (get(KEY_NO) === '1') { set(KEY_CLOSED, String(Date.now())); del(KEY_NO); }   // second no: rest for 3 days
        else { set(KEY_NO, '1'); setTimeout(show, Math.max(15000, SECOND - (Date.now() - start))); }   // first no: one more ask at ~2 min
      }
      wrap.remove();
    };
    wrap.querySelector('.email-pop-x').addEventListener('click', close);
    wrap.querySelector('.email-pop-no').addEventListener('click', close);

    var form = wrap.querySelector('form'), msg = wrap.querySelector('.email-pop-msg');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('button'), email = form.querySelector('input').value;
      btn.disabled = true;
      fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, source: 'popup' }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); }); })
        .then(function () {
          set(KEY_SUB, '1');
          form.hidden = true; wrap.querySelector('.email-pop-fine').hidden = true;
          wrap.querySelector('.email-pop-no').textContent = 'Close';
          msg.textContent = "✓ You're in! Your free 30-Day Practice Program is on its way to your inbox.";
          document.querySelectorAll('[data-sub-top], #homeSub').forEach(function (el) { el.hidden = true; });
        })
        .catch(function (err) { msg.textContent = '⚠ ' + err.message; btn.disabled = false; });
    });
    var input = form.querySelector('input'); if (input && window.innerWidth > 700) input.focus();
  }
  setTimeout(show, DELAY);
})();

/* Email sign-up banner, the same on every page, at the TOP of the page right under the header and sponsor banners
   (owner, Dec 18, 2026): more tournaments, live stream alerts and results in your inbox. It replaces the older small
   sign-up box. Hidden for anyone already signed up on this device. */
(function () {
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  if (window.top !== window.self || /^\/(admin|embed|print)\b/.test(location.pathname)) return;
  function add() {
    if (get('bat_subscribed') || document.querySelector('.sub-band')) return;
    var main = document.querySelector('main#app, main#main'); if (!main) return;
    document.documentElement.classList.add('has-sub-band');   // hides the older small sign-up boxes
    var band = document.createElement('section');
    band.className = 'sub-band'; band.setAttribute('aria-labelledby', 'subBandTitle');
    band.innerHTML = '<div class="wrap sub-band-in">' +
      '<div class="sub-band-txt"><p class="sub-band-kick">📬 Free email notifications</p>' +
      '<h2 id="subBandTitle">Want more pool? Get it in your inbox.</h2>' +
      '<ul class="sub-band-list"><li><b>🎱 More tournaments</b> near you, every day</li><li><b>📺 Live stream alerts</b> when the big matches go live</li><li><b>🏆 Results and more pool</b> at a moment’s notice</li></ul></div>' +
      '<form class="sub-band-form"><label class="sr-only" for="subBandEmail">Your email</label>' +
      '<input id="subBandEmail" type="email" name="email" required placeholder="you@email.com" autocomplete="email">' +
      '<button class="btn btn-gold" type="submit">Sign me up</button>' +
      '<p class="sub-band-fine">Free. One email a day. Unsubscribe any time.</p><p class="sub-band-msg" aria-live="polite"></p></form></div>';
    main.parentNode.insertBefore(band, main);
    var form = band.querySelector('form'), msg = band.querySelector('.sub-band-msg');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = form.querySelector('button'), email = form.querySelector('input').value;
      btn.disabled = true; msg.textContent = '';
      fetch('/api/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, source: 'banner' }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); }); })
        .then(function () {
          set('bat_subscribed', '1');
          form.querySelector('input').hidden = true; btn.hidden = true; form.querySelector('.sub-band-fine').hidden = true;
          msg.textContent = "✓ You're in! Your free 30-Day Practice Program is on its way to your inbox.";
          document.querySelectorAll('.email-pop').forEach(function (el) { el.remove(); });
        })
        .catch(function (err) { msg.textContent = '⚠ ' + err.message; btn.disabled = false; });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();
