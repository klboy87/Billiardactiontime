/* Site-wide email sign-up pop-up (every page). Owner rules, Dec 6 2026:
   - Shows about 15 seconds after a page opens.
   - Only "No thanks" or the X closes it (no tap-outside, no Escape).
   - Closing it on any page snoozes it on every page for 3 days (one flag for the whole site).
   - Never shown to anyone signed up on this device, or anyone who arrived from one of our emails. */
(function () {
  var KEY_CLOSED = 'bat_popup_closed', KEY_SUB = 'bat_subscribed', SNOOZE = 3 * 864e5, DELAY = 15000;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // People who click through from our newsletter are already subscribers.
  if (/[?&]utm_source=newsletter\b/.test(location.search)) set(KEY_SUB, '1');
  if (window.top !== window.self) return;                       // embedded widgets on other sites
  if (/^\/(admin|embed|print)\b/.test(location.pathname)) return;

  function blocked() {
    if (get(KEY_SUB)) return true;
    return Date.now() - Number(get(KEY_CLOSED) || 0) < SNOOZE;
  }
  if (blocked()) return;

  setTimeout(function () {
    if (blocked() || document.querySelector('.email-pop')) return;   // re-check: they may have signed up or closed it elsewhere meanwhile
    var wrap = document.createElement('div');
    wrap.className = 'email-pop';
    wrap.innerHTML = '<div class="email-pop-box" role="dialog" aria-modal="true" aria-labelledby="emailPopTitle">' +
      '<button type="button" class="email-pop-x" aria-label="Close">×</button>' +
      '<div class="email-pop-ic">🎱</div>' +
      '<h2 id="emailPopTitle">Never miss a tournament</h2>' +
      '<p class="muted">Get a free daily pool tip plus the best tournaments near you. Unsubscribe any time.</p>' +
      '<form class="email-pop-form"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-green" type="submit">Sign me up</button></form>' +
      '<p class="email-pop-msg" aria-live="polite"></p>' +
      '<button type="button" class="email-pop-no">No thanks</button>' +
      '<p class="email-pop-fine">Subscribe and this pop-up won’t show again.</p>' +
      '</div>';
    document.body.appendChild(wrap);

    var close = function () {
      if (!get(KEY_SUB)) set(KEY_CLOSED, String(Date.now()));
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
          msg.textContent = "✓ You're in! Watch for tomorrow's email.";
          document.querySelectorAll('[data-sub-top], #homeSub').forEach(function (el) { el.hidden = true; });
        })
        .catch(function (err) { msg.textContent = '⚠ ' + err.message; btn.disabled = false; });
    });
    var input = form.querySelector('input'); if (input && window.innerWidth > 700) input.focus();
  }, DELAY);
})();
