/* QR screen (/signup/qr): keep the screen awake while it's showing so it doesn't dim mid-scan. */
(function () {
  var lock = null;
  function awake() { try { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {}); } catch (e) {} }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') awake(); });
  awake();
})();
