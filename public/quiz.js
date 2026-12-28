/* True-or-false pool quizzes (/quizzes/...): reveal each answer, then the score at the end. */
(function () {
  var quiz = document.getElementById('quiz'), out = document.getElementById('quizScore');
  if (!quiz || !out) return;
  var total = Number(quiz.getAttribute('data-total')) || 0, done = 0, right = 0;
  quiz.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]'); if (!b) return;
    var li = b.closest('.qz'); if (!li || li.getAttribute('data-done')) return;
    li.setAttribute('data-done', '1');
    var ok = b.getAttribute('data-a') === li.getAttribute('data-ok');
    done++; if (ok) right++;
    li.querySelectorAll('button').forEach(function (x) {
      x.disabled = true;
      if (x.getAttribute('data-a') === li.getAttribute('data-ok')) { x.style.background = '#1e7b3f'; x.style.color = '#fff'; x.style.borderColor = '#1e7b3f'; }
      else if (x === b) { x.style.background = '#b91c1c'; x.style.color = '#fff'; x.style.borderColor = '#b91c1c'; }
    });
    var why = li.querySelector('.qz-why'), t = li.querySelector('template');
    why.innerHTML = '<b>' + (ok ? '✅ Right!' : '❌ Not quite.') + '</b> ' + (li.getAttribute('data-ok') === '1' ? 'True. ' : 'False. ') + (t ? t.innerHTML : '');
    why.hidden = false;
    if (done === total) {
      var pct = right / total, msg = pct === 1 ? 'Perfect score. You know your pool!' : pct >= .8 ? 'Great score. Shark territory.' : pct >= .5 ? 'Not bad. Keep playing.' : 'Time to hit the books, and the table.';
      out.innerHTML = '<p style="margin:0;font-size:22px;font-weight:800">You got ' + right + ' out of ' + total + '</p><p style="margin:6px 0 0">' + msg + ' Try another quiz below.</p>';
      out.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      out.innerHTML = '<p class="muted" style="margin:0">' + done + ' of ' + total + ' answered · ' + right + ' right so far</p>';
    }
  });
})();
