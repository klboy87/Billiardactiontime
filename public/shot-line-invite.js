/* Shot Line invite sign-up: any <form data-invite-form> adds the email to the Shot Line invite list
   (its own list on the admin dashboard, not the daily email list). data-spot says where they signed up. */
(function () {
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function done(form, msg) {
    form.hidden = true;
    if (msg) msg.textContent = "✓ You're on the invite list! Shot Line isn't out yet, so nothing comes today. We'll email your invite when it's released.";
  }
  function wire() {
    document.querySelectorAll('form[data-invite-form]').forEach(function (form) {
      if (form.dataset.wired) return; form.dataset.wired = '1';
      var msg = form.parentNode.querySelector('[data-invite-msg]');
      if (get('bat_invite')) { done(form, msg); return; }
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = form.querySelector('button'), email = form.querySelector('input').value;
        btn.disabled = true;
        fetch('/api/shotline-invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, spot: form.getAttribute('data-spot') || 'other' }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Something went wrong'); }); })
          .then(function () { set('bat_invite', '1'); done(form, msg); })
          .catch(function (err) { if (msg) msg.textContent = '⚠ ' + err.message; btn.disabled = false; });
      });
    });
  }
  // On the invite page, hide the site's general daily-email box so nobody mistakes it for the invite list.
  if (/^\/shot-line\/?$/.test(location.pathname)) {
    var hide = function () { document.querySelectorAll('[data-sub-top]').forEach(function (el) { el.hidden = true; el.style.display = 'none'; }); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hide); else hide();
  }
  // Count clicks on Shot Line sign-up links and buttons (admin dashboard: "Clicked to sign up"). Nothing personal is sent.
  function beacon() {
    var body = JSON.stringify({ kind: 'shotline-signup', page: location.pathname.slice(0, 120) });
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return; } catch (e) {}
    try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-sl-signup], form[data-invite-form] button[type="submit"]') : null;
    if (t) beacon();
  }, true);
  // The Weekly Rack: count clicks on "Email us to join" (businesses). Shown on the admin dashboard.
  document.addEventListener('click', function (e) {
    if (!(e.target && e.target.closest && e.target.closest('[data-wr-email]'))) return;
    var body = JSON.stringify({ kind: 'newsletter-biz', page: location.pathname.slice(0, 120) });
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return; } catch (e2) {}
    try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e2) {}
  }, true);
  // Share button: share the Shot Line page. Every share is counted on the admin dashboard with how it was
  // shared, and the link carries ?ref=share so we can count the people who open it.
  var SHARE_URL = location.origin + '/shot-line?ref=share&utm_source=share&utm_medium=social&utm_campaign=shotline';
  var SHARE_TEXT = 'Shot Line is a new pool aiming app: point your phone at the table and see the aim line, banks and kicks. Coming soon, invite only. Join the list:';
  function countShare(how) {
    var body = JSON.stringify({ kind: 'shotline-share', page: '/share:' + how });
    try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return; } catch (e) {}
    try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
  }
  function shareMsg(box, t) { var m = box && box.querySelector('[data-sl-share-msg]'); if (m) m.textContent = t; }
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-sl-share]') : null;
    var how = e.target && e.target.closest ? e.target.closest('[data-sl-share-how]') : null;
    if (!btn && !how) return;
    var box = (btn || how).closest('section, .sl-share-wrap') || document;
    var menu = box.querySelector('[data-sl-share-menu]');
    if (btn) {
      if (navigator.share) {
        navigator.share({ title: 'Shot Line: aim any shot with your phone', text: SHARE_TEXT, url: SHARE_URL })
          .then(function () { countShare('phone-share'); shareMsg(box, '✓ Thanks for sharing!'); })
          .catch(function (err) { if (err && err.name !== 'AbortError' && menu) menu.hidden = false; });
      } else if (menu) menu.hidden = !menu.hidden;
      return;
    }
    var k = how.getAttribute('data-sl-share-how'), u = encodeURIComponent(SHARE_URL), t = encodeURIComponent(SHARE_TEXT);
    countShare(k);
    if (k === 'copy') {
      var done = function () { shareMsg(box, '✓ Link copied. Paste it anywhere to share.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(SHARE_URL).then(done, function () { window.prompt('Copy this link:', SHARE_URL); });
      else window.prompt('Copy this link:', SHARE_URL);
      return;
    }
    var href = { facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + u, x: 'https://twitter.com/intent/tweet?text=' + t + '&url=' + u,
      text: 'sms:?&body=' + t + '%20' + u, email: 'mailto:?subject=' + encodeURIComponent('Check out Shot Line') + '&body=' + t + '%20' + u }[k];
    if (!href) return;
    if (k === 'facebook' || k === 'x') window.open(href, '_blank', 'noopener,width=600,height=520'); else location.href = href;
    shareMsg(box, '✓ Thanks for sharing!');
  });
  window.batWireInvite = wire;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
