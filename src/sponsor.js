// Sponsor banner shown under the header on every page (app shell + server-rendered SEO pages).
// To change the link or swap sponsors, edit this file only.
export const SPONSOR_URL = 'https://lh-inventions.square.site/';
// Sponsors' real store links. The banner links to /go/<key> on our site, which counts the click
// (shown on the admin dashboard) and then sends the visitor straight on to the store.
export const SPONSORS = { bridgemates: { name: 'BridgeMates', url: SPONSOR_URL }, shotline: { name: 'Shot Line app (our own banner)', url: '/shot-line#invite' } };

export function sponsorBannerHtml() {
  return `<a class="spn" href="/go/bridgemates" target="_blank" rel="sponsored noopener nofollow" aria-label="BridgeMates — shop bridge heads and cue accessories (opens the LH Inventions store)">
  <span class="wrap spn-in">
    <img class="spn-logo" src="/sponsors/bm-logo.jpg" width="96" height="59" alt="LH BridgeMates logo">
    <span class="spn-txt"><span class="spn-tag">Sponsor</span><strong>BridgeMates</strong><span class="spn-sub">Bridge heads, cue holders &amp; rail tools</span></span>
    <span class="spn-pics" aria-hidden="true"><img src="/sponsors/bm-combo.jpg" width="56" height="56" alt="" loading="lazy"><img src="/sponsors/bm-x2.jpg" width="56" height="56" alt="" loading="lazy"><img src="/sponsors/bm-holder.jpg" width="56" height="56" alt="" loading="lazy"></span>
    <span class="spn-cta">Shop now →</span>
  </span>
</a>
${shotLineBannerHtml()}
<div class="spn-adv wrap"><a href="/advertise">📣 Your business here? Advertise with us</a></div>`;
}

// Our own Shot Line app, shown like a sponsor banner: screenshots + "Get the invite". The click is counted
// (/go/shotline, on the admin dashboard) and lands on the invite sign-up at /shot-line.
export function shotLineBannerHtml() {
  return `<a class="spn spn-sl" href="/go/shotline" aria-label="New: Shot Line, the aiming app for your phone. Invite only, sign up to get the invite">
  <span class="wrap spn-in">
    <span class="spn-sl-badge" aria-hidden="true">🎯</span>
    <span class="spn-txt"><span class="spn-tag">New app · Invite only</span><strong>Shot Line</strong><span class="spn-sub">Point your phone at the table: aim line, cut angle, banks &amp; cue ball path</span></span>
    <span class="spn-pics" aria-hidden="true"><img src="/sponsors/shot-line-straight-sq.jpg" width="56" height="56" alt="" loading="lazy"><img src="/sponsors/shot-line-bank-sq.jpg" width="56" height="56" alt="" loading="lazy"><img src="/sponsors/shot-line-readout-sq.jpg" width="56" height="56" alt="" loading="lazy"></span>
    <span class="spn-cta">Get the invite →</span>
  </span>
</a>`;
}
