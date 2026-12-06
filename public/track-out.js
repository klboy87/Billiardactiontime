/* Counts clicks on Amazon gear links (shown on the admin dashboard under Sponsor Ad Clicks), with the page
   they came from. The link itself is untouched: the visitor goes straight to Amazon as usual and the
   count is sent in the background. No personal details are sent. */
(function () {
  function amazon(a) { return a && /(^|\.)amazon\.com$|^amzn\.to$/i.test(a.hostname || ''); }
  function send(kind) {
    var body = JSON.stringify({ kind: kind, page: (location.pathname + (location.hash.indexOf('#/') === 0 ? location.hash.split('?')[0] : '')).slice(0, 120) });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track-out', new Blob([body], { type: 'application/json' }))) return;
    } catch (e) {}
    try { fetch('/api/track-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }); } catch (e) {}
  }
  // Left, middle and keyboard clicks all count; one listener covers links added to the page later too.
  function onClick(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (amazon(a)) send('amazon');
  }
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', function (e) { if (e.button === 1) onClick(e); }, true);
})();
