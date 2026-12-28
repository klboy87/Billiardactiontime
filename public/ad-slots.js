/* Turns on each in-article AdSense ad space on the page (src/ads.js). */
(function () {
  var slots = document.querySelectorAll('ins.adsbygoogle:not([data-adsbygoogle-status])');
  for (var i = 0; i < slots.length; i++) { try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {} }
})();
