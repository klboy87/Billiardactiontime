/* In-person sign-up page (/signup): save the email, show a big "You're in!", then clear for the next person. */
(function () {
  var box = document.getElementById('box'), f = document.getElementById('f'), input = document.getElementById('email');
  var btn = document.getElementById('go'), msg = document.getElementById('msg'), title = document.getElementById('doneTitle');
  var timer = null;
  function reset() {
    clearTimeout(timer); box.classList.remove('shown'); f.reset(); msg.textContent = ''; msg.className = 'msg'; btn.disabled = false;
    setTimeout(function () { input.focus(); }, 50);
  }
  box.addEventListener('click', function () { if (box.classList.contains('shown')) reset(); });
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = input.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Check the email address and try again'; msg.className = 'msg err'; input.focus(); return; }
    btn.disabled = true; msg.textContent = 'Saving…'; msg.className = 'msg';
    fetch('/api/signup-in-person', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, website: f.website.value }) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error((x.d && x.d.error) || 'Something went wrong');
        title.textContent = x.d.already ? "You're already on the list!" : "You're in!";
        input.blur(); box.classList.add('shown');
        timer = setTimeout(reset, 5000);   // ready for the next person
      })
      .catch(function (err) { btn.disabled = false; msg.textContent = err.message || 'No connection. Try again.'; msg.className = 'msg err'; });
  });
})();
