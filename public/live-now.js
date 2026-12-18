/* LIVE NOW bar at the top of every page: streams the owner sends in while they are live (content/live-now.json,
   served by /api/live-now). Nothing live: nothing shows. Clicks count as 'live-now' on the admin dashboard. */
(function () {
  if (window.top !== window.self || /^\/(admin|embed|print)\b/.test(location.pathname)) return;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  fetch('/api/live-now').then(function (r) { return r.json(); }).then(function (d) {
    var s = (d && d.streams) || []; if (!s.length || document.querySelector('.live-bar')) return;
    var bar = document.createElement('div');
    bar.className = 'live-bar';
    bar.innerHTML = '<div class="wrap live-bar-in"><span class="live-dot" aria-hidden="true"></span><b>LIVE NOW</b>' +
      s.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener" data-live>' + esc(x.title) + (x.where ? ' <span>· ' + esc(x.where) + '</span>' : '') + ' ▶</a>'; }).join('') + '</div>';
    var hdr = document.querySelector('header.hdr');
    if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(bar, hdr.nextSibling); else document.body.insertBefore(bar, document.body.firstChild);
    bar.addEventListener('click', function (e) {
      if (!e.target.closest('[data-live]')) return;
      var body = JSON.stringify({ kind: 'live-now', page: location.pathname.slice(0, 120) });
      try { if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return; } catch (err) {}
      try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (err) {}
    });
  }).catch(function () {});
})();
