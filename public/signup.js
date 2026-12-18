/* In-person sign-up page (/signup): three cards (email, phone, address), each saves on its own.
   "Done · Next person" clears everything; it also clears itself 2 minutes after the last save. */
(function () {
  var cards = [].slice.call(document.querySelectorAll('form.card')), hp = document.getElementById('website'), idle = null;
  var DONE = { email: "✓ Email saved. Watch for it tomorrow morning (check spam).", phone: '✓ Phone number saved.', address: "✓ Address saved. Watch your mailbox!" };
  function reset() {
    clearTimeout(idle);
    cards.forEach(function (f) { f.reset(); f.classList.remove('saved'); var m = f.querySelector('.msg'); m.textContent = ''; m.className = 'msg'; f.querySelector('button').disabled = false; });
    window.scrollTo(0, 0);
  }
  document.getElementById('next').addEventListener('click', reset);
  cards.forEach(function (f) {
    var kind = f.getAttribute('data-kind'), msg = f.querySelector('.msg'), btn = f.querySelector('button');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var body = { kind: kind, website: hp.value };
      [].forEach.call(f.elements, function (el) { if (el.name) body[el.name] = el.value; });
      btn.disabled = true; msg.textContent = 'Saving…'; msg.className = 'msg';
      fetch('/api/signup-in-person', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (x) {
          if (!x.ok) throw new Error((x.d && x.d.error) || 'Something went wrong');
          msg.textContent = kind === 'email' && x.d.already ? "✓ You're already on the email list!" : DONE[kind];
          if (document.activeElement) document.activeElement.blur();
          f.classList.add('saved');
          clearTimeout(idle); idle = setTimeout(reset, 120000);
        })
        .catch(function (err) { btn.disabled = false; msg.textContent = err.message || 'No connection. Try again.'; msg.className = 'msg err'; });
    });
  });
})();
