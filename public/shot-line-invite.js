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
  window.batWireInvite = wire;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
