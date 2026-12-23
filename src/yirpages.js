// Pages for the 2026 Year in Review: the sales page, the checkout form, the thank-you page and short message pages.
import { layout } from './seo.js';
import * as Y from './yearinreview.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `<style>
.yir img{height:auto;max-width:100%}.yir{--yn:#0e1a33;--yg:#1e7b3f;--yo:#f2b632;--ym:#5a6272;--yl:#d6dbe6;font-family:Barlow,Arial,sans-serif}
.yir h1,.yir h2,.yir h3,.yir .yc{font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;line-height:1.05;margin:0}
.yir .yb{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 24px;border-radius:10px;border:0;font:700 17px Barlow,Arial,sans-serif;text-decoration:none;cursor:pointer;background:var(--yg);color:#fff}
.yir .yb:hover{background:#17652f}.yir .yb.big{font-size:19px;min-height:56px;padding:14px 30px}.yir .yb.gold{background:var(--yo);color:#1a1300}
.yir .yb:focus-visible{outline:3px solid var(--yo);outline-offset:2px}
.yir .yhero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:clamp(24px,4vw,56px);align-items:center;margin:20px 0}
.yir .mock{width:100%;max-width:380px;aspect-ratio:17/22;margin:0 auto;background:var(--yn);color:#fff;border-radius:6px;padding:9% 9% 7%;display:flex;flex-direction:column;box-shadow:18px 24px 0 -6px var(--yo),0 30px 60px rgba(14,26,51,.35);border-top:10px solid var(--yo);container-type:inline-size}
.yir .m1{font-family:"Barlow Condensed",Arial,sans-serif;font-weight:700;font-size:5cqw;color:var(--yo)}
.yir .m2{font-family:"Barlow Condensed",Arial,sans-serif;font-weight:800;font-size:17cqw;line-height:.92;text-transform:uppercase;margin-top:4%}
.yir .m3{font-family:"Barlow Condensed",Arial,sans-serif;font-weight:800;font-size:11cqw;line-height:1;color:var(--yo);text-transform:uppercase;margin-top:3%}
.yir .ball{margin:auto auto 0;width:42%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 6%,#2a2a2a 7% 60%,#000 100%);display:grid;place-items:center}
.yir .ball span{width:46%;aspect-ratio:1;border-radius:50%;background:#fff;color:#000;display:grid;place-items:center;font:800 9cqw Barlow,Arial,sans-serif}
.yir .m4{margin-top:7%;font-size:4.2cqw;color:#cdd5e6;border-top:1px solid #2c3a5c;padding-top:4%;display:flex;justify-content:space-between}
.yir .kick{font-family:"Barlow Condensed",Arial,sans-serif;font-weight:700;font-size:15px;color:var(--yg);margin-bottom:8px}
.yir h1{font-size:clamp(38px,5.4vw,58px);font-weight:800;text-transform:uppercase}
.yir .lede{font-size:18px;color:var(--ym);max-width:60ch;margin:14px 0 20px}
.yir .price{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:6px 0 18px}
.yir .price strong{font-family:"Barlow Condensed",Arial,sans-serif;font-size:52px;font-weight:800;line-height:1}
.yir .price small{color:var(--ym);font-size:15px}
.yir .trust{list-style:none;padding:0;margin:18px 0 0;display:grid;gap:6px;color:var(--ym);font-size:15px}
.yir .trust li::before{content:"✓";color:var(--yg);font-weight:800;margin-right:8px}
.yir .yfacts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:clamp(24px,4vw,44px) 0 0;padding:0;list-style:none}
.yir .yfacts li{background:#fff;border:1px solid var(--yl);border-radius:10px;padding:12px}
.yir .yfacts b{display:block;font-family:"Barlow Condensed",Arial,sans-serif;font-size:26px;line-height:1}
.yir .yfacts span{font-size:14px;color:var(--ym)}
.yir .ysec{margin-top:clamp(32px,5vw,60px)}
.yir .ysec h2{font-size:clamp(28px,3.4vw,38px);font-weight:800;text-transform:uppercase;margin-bottom:14px}
.yir .sub{color:var(--ym);margin:-6px 0 16px;max-width:62ch}
.yir .teasers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.yir .teasers article{background:#fff;border:1px solid var(--yl);border-top:4px solid var(--yg);border-radius:10px;padding:16px}
.yir .mo{font-family:"Barlow Condensed",Arial,sans-serif;font-weight:700;color:#8a5d00;font-size:15px}
.yir .teasers h3{font-size:23px;font-weight:800;margin:4px 0 6px}
.yir .teasers p{margin:0;color:var(--ym);font-size:15px}
.yir .lockband{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:clamp(20px,4vw,48px);align-items:center;background:var(--yn);color:#fff;border-radius:16px;padding:clamp(20px,4vw,44px)}
.yir .locks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.yir .locks img{width:100%;border-radius:4px;transform:rotate(-2deg)}.yir .locks img:nth-child(2){transform:translateY(-10px)}.yir .locks img:nth-child(3){transform:rotate(2deg)}
.yir .lockband h2{color:#fff;margin:8px 0 10px}.yir .lockband p{color:#cdd5e6;margin:0 0 18px}.yir .lockband svg{color:var(--yo)}
.yir .awards{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:24px;align-items:start}
.yir .aw{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.yir .aw li{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--yl);border-radius:10px;padding:12px 14px;font-weight:700}
.yir .aw li span{margin-left:auto;font-weight:600;font-size:13px;color:var(--ym)}.yir .aw svg{flex:none;color:var(--yo)}
.yir .for{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.yir .for div{background:#fff;border:1px solid var(--yl);border-radius:10px;padding:14px}
.yir .for b{font-family:"Barlow Condensed",Arial,sans-serif;font-size:21px;display:block}.yir .for p{margin:4px 0 0;color:var(--ym);font-size:15px}
.yir .gift{display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap;background:#fbf5e4;border:2px solid var(--yo);border-radius:16px;padding:clamp(18px,3vw,32px)}
.yir .gift p{margin:6px 0 0;max-width:60ch}
.yir .yfaq{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 28px}
.yir .yfaq h3{font-size:21px;font-weight:700;margin-bottom:4px}.yir .yfaq p{margin:0;color:var(--ym)}
.yir .final{text-align:center;background:var(--yg);color:#fff;border-radius:16px;padding:clamp(24px,4vw,48px)}
.yir .final h2{color:#fff}.yir .final p{margin:8px 0 20px;font-size:18px}.yir .final .yb{background:#fff;color:var(--yg)}
.yir .stick{position:fixed;left:0;right:0;bottom:0;display:none;align-items:center;justify-content:space-between;gap:10px;background:var(--yn);color:#fff;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));border-top:3px solid var(--yo);z-index:50}
.yir .stick .yb{min-height:44px;padding:8px 18px}
.yir .panel{max-width:720px;margin:24px auto;background:#fff;border:1px solid var(--yl);border-radius:14px;padding:clamp(20px,4vw,36px)}
.yir .panel h1{font-size:clamp(30px,4.4vw,44px)}
.yir label{display:block;font-weight:600;font-size:14px;margin:14px 0 6px}
.yir input,.yir select{width:100%;min-height:48px;padding:0 14px;border:1px solid var(--yl);border-radius:8px;background:#fff;font:16px Barlow,Arial,sans-serif;box-sizing:border-box}
.yir input[aria-invalid=true],.yir select[aria-invalid=true]{border-color:#c62828}
.yir .yreq{color:#c62828}.yir .err{color:#c62828;font-weight:600;margin:12px 0 0}
.yir .grp{font-family:"Barlow Condensed",Arial,sans-serif;font-weight:700;font-size:21px;margin:22px 0 0}
.yir .three{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,.8fr) minmax(0,.9fr);gap:10px}
.yir .sumrow{display:flex;justify-content:space-between;gap:12px;align-items:center;background:var(--yn);color:#fff;border-radius:10px;padding:14px 16px;margin:16px 0 4px}
.yir .ynote{font-size:14px;color:var(--ym);margin-top:12px}
.yir .callout{border-left:4px solid var(--yo);background:#fbf5e4;padding:12px 14px;border-radius:0 8px 8px 0;margin-top:16px}
@media(max-width:820px){.yir .yhero,.yir .lockband,.yir .awards{grid-template-columns:1fr}.yir .teasers,.yir .for,.yir .yfacts{grid-template-columns:1fr 1fr}.yir .yfaq{grid-template-columns:1fr}.yir .mock{max-width:300px}}
@media(max-width:560px){.yir .teasers,.yir .aw{grid-template-columns:1fr}.yir .stick{display:flex}.yir{padding-bottom:70px}.yir .three{grid-template-columns:1fr 1fr}.yir .three>div:first-child{grid-column:1/-1}}
</style>`;

const MOCK = (label = true) => `<div class="mock"${label ? ' role="img" aria-label="The Weekly Rack 2026 Year in Review cover"' : ' aria-hidden="true"'}><div class="m1">Billiard Action Time · Special edition</div><div class="m2">The Weekly Rack</div><div class="m3">2026 Year in Review</div><div class="ball" aria-hidden="true"><span>8</span></div><div class="m4"><span>50 pages</span><span>billiardactiontime.com</span></div></div>`;
const BUY = `${Y.PATH}/checkout`;
const TEASE = [
  ['January', 'A tenth title at Derby City', "One of the game's greats adds to a record nobody else is close to."],
  ['March', 'Four US Opens in ten days', "Four titles, and one man leaves Griff's with two of them. Guess who."],
  ['July', 'A world title decided on video review', 'The call that crowned a champion, and the replay that settled it.'],
  ['August', 'The first hill-hill US Open final in 35 years', 'One rack for everything, in Frisco.'],
  ['October', "Asia's streak meets the Rest of the World", 'Two straight Reyes Cups for Asia. Then Manila.'],
  ['Year-round', 'The local tours', 'From the Joss Tour to the Q City 9-Ball Tour to the NWPA: splits at 3 a.m., father against son, and first titles.']
];
const TROPHY = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/></svg>';
const LOCK = '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

// deal: null (normal page), { left } while the launch deal is open for a deal-link visitor, or { gone: true } once it's over.
const DEALCSS = `<style>.ydeal{background:#fff4d6;border:2px solid #e0a21b;border-radius:12px;padding:14px 16px;margin:0 0 18px;color:#0e1a33;text-align:center;font-weight:700}
.ydeal b{color:#b45309}.ydeal small{display:block;font-weight:400;color:#374151;margin-top:4px}.yir .was{text-decoration:line-through;color:#9ca3af;font-size:.6em;margin-left:8px}</style>`;
function dealBits(deal) {
  if (!deal) return { buy: BUY, price: '$19.99', priceHtml: '<strong>$19.99</strong>', banner: '' };
  if (deal.gone) return { buy: BUY, price: '$19.99', priceHtml: '<strong>$19.99</strong>', banner: `${DEALCSS}<div class="ydeal">The $${(Y.DEAL.cents / 100).toFixed(2)} launch deal is over: all ${Y.DEAL.limit} copies were claimed or the time ran out. You can still get the issue for $19.99.</div>` };
  return { buy: `${BUY}?deal=${Y.DEAL.code}`, price: `$${(Y.DEAL.cents / 100).toFixed(2)}`, priceHtml: `<strong>$${(Y.DEAL.cents / 100).toFixed(2)}<span class="was">$19.99</span></strong>`,
    banner: `${DEALCSS}<div class="ydeal">🔥 Launch deal: <b>$${(Y.DEAL.cents / 100).toFixed(2)}</b> for the first ${Y.DEAL.limit} buyers · <b>${deal.left} of ${Y.DEAL.limit} left</b><small>Ends ${Y.DEAL.endsLabel} at 11:59 PM Eastern, or when the ${Y.DEAL.limit} copies are gone.</small></div>` };
}

export function salesPage(cfg, deal = null) {
  const d = dealBits(deal);
  const body = `${CSS}<div class="yir">${d.banner}
  <div class="yhero">
    <div>${MOCK()}</div>
    <div>
      <div class="kick">New · Digital magazine · Instant download</div>
      <h1>Relive every rack of 2026</h1>
      <p class="lede">The Weekly Rack's 2026 Year in Review is the whole pool season in one place: the world titles, the upsets, the hill-hill finals and the local heroes from your own tour, told month by month across 50 full-color pages.</p>
      <div class="price">${d.priceHtml}<small>One-time purchase · yours to keep</small></div>
      <a class="yb big" href="${d.buy}">Get my copy now</a>
      <ul class="trust"><li>Download in seconds, right after you pay</li><li>Secure checkout by Stripe: card, Apple Pay or Google Pay</li><li>Read it on your phone, tablet or computer, or print it</li></ul>
    </div>
  </div>
  <ul class="yfacts"><li><b>50</b><span>full-color pages</span></li><li><b>12</b><span>months, 4 pages each</span></li><li><b>34</b><span>event photos</span></li><li><b>2027</b><span>tournament calendar inside</span></li></ul>
  <div class="ysec"><h2>A few of the stories inside</h2><p class="sub">No spoilers here. You'll have to open the issue to find out how they end.</p>
    <div class="teasers">${TEASE.map(([m, h, p]) => `<article><div class="mo">${esc(m)}</div><h3>${esc(h)}</h3><p>${esc(p)}</p></article>`).join('')}</div></div>
  <div class="ysec lockband">
    <div class="locks" aria-hidden="true"><img src="/img/yir/lock31.jpg" alt="" width="340" height="440"><img src="/img/yir/lock42.jpg" alt="" width="340" height="440"><img src="/img/yir/lock48.jpg" alt="" width="340" height="440"></div>
    <div>${LOCK}<h2>50 pages, locked until you're in</h2><p>Big-event coverage, the regional tours from Maine to Washington, the winners tables, the year's paydays and our full 2026 champions list.</p><a class="yb" href="${d.buy}">Unlock all 50 pages for ${d.price}</a></div>
  </div>
  <div class="ysec awards"><div><h2>Our 2026 awards</h2><p class="sub">Six picks, six arguments waiting to happen at your pool room. The winners are revealed inside.</p></div>
    <ul class="aw">${['Player of the Year', 'Woman of the Year', 'American of the Year', 'Breakthrough of the Year', 'Match of the Year', 'League Team of the Year'].map(a => `<li>${TROPHY}${a}<span>Inside</span></li>`).join('')}</ul></div>
  <div class="ysec"><h2>Made for</h2><div class="for">${[['Players', 'See where your tour, your rivals and your room fit into the year.'], ['League teams', 'The APA, VNEA, BCA and Ultimate Pool champions, all in one place.'], ['Room owners', 'Leave a copy on the counter. Your regulars will read it cover to cover.'], ['Fans', 'Every major, every world title, every big payday of 2026.']].map(([b, p]) => `<div><b>${b}</b><p>${p}</p></div>`).join('')}</div></div>
  <div class="ysec gift"><div><h2>Need a last-minute gift?</h2><p>No shipping, no waiting. Buy it now, and the download link is in your inbox in seconds, ready to forward or print for the pool player in your life.</p></div><a class="yb gold" href="${d.buy}">Buy it as a gift</a></div>
  <div class="ysec"><h2>Good to know</h2><div class="yfaq">
    <div><h3>How do I get it?</h3><p>Right after you pay, you land on a page with your download button, and we email the same link to the address you entered.</p></div>
    <div><h3>Can I download it again?</h3><p>Yes. Your link works for up to ${Y.DOWNLOAD_LIMIT} downloads, so you can save it to your phone and your computer.</p></div>
    <div><h3>Can I print it?</h3><p>Yes. It's a letter-size PDF, ready for a home printer or a print shop.</p></div>
    <div><h3>Is checkout safe?</h3><p>Payment runs through Stripe. We never see or store your card number.</p></div>
    <div><h3>Who makes it?</h3><p>The Billiard Action Time team, who track thousands of pool tournaments across the country.</p></div>
    <div><h3>Problems with an order?</h3><p>Reach out to the team at <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a> and we'll make it right.</p></div>
  </div></div>
  <div class="ysec final"><h2>The 2026 season only happens once</h2><p>Keep it, print it, settle arguments with it.</p><a class="yb big" href="${d.buy}">Get the Year in Review for ${d.price}</a></div>
  <div class="stick"><span><b>2026 Year in Review</b> · ${d.price}</span><a class="yb" href="${d.buy}">Buy now</a></div>
</div>`;
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'Product', name: 'The Weekly Rack: 2026 Year in Review', description: '50-page digital magazine covering the 2026 pool season, month by month.', brand: { '@type': 'Brand', name: 'Billiard Action Time' },
    offers: { '@type': 'Offer', price: '19.99', priceCurrency: 'USD', availability: 'https://schema.org/InStock', url: cfg.publicUrl + Y.PATH } }];
  return layout(cfg, { title: 'The Weekly Rack: 2026 Year in Review (50-page PDF) | Billiard Action Time', description: 'The whole 2026 pool season in one 50-page digital magazine: world titles, upsets, hill-hill finals and local tours, month by month. $19.99, instant download.', path: Y.PATH, body, jsonld });
}

export function checkoutPage(cfg, { canceled = false, ready = true, deal = null } = {}) {
  const d = dealBits(deal);
  const body = `${CSS}<div class="yir"><div class="panel">
  <h1>Checkout</h1>${d.banner}
  ${canceled ? '<p class="callout">Your payment wasn\'t finished, so you haven\'t been charged. You can try again below.</p>' : ''}
  <div class="sumrow"><span><b>The Weekly Rack: 2026 Year in Review</b><br><span style="color:#cdd5e6;font-size:14px">50-page PDF · instant download</span></span><b style="font-size:22px">${d.price}</b></div>
  <form id="yirForm" novalidate>${deal && !deal.gone ? `<input type="hidden" name="deal" value="${Y.DEAL.code}">` : ''}
    <div class="grp">Contact</div>
    <label for="em">Email <span class="yreq">*</span> <span style="font-weight:400;color:var(--ym)">(your download link is sent here)</span></label>
    <input id="em" name="email" type="email" autocomplete="email" required>
    <div class="grp">Address</div>
    <label for="nm">Full name <span class="yreq">*</span></label><input id="nm" name="name" autocomplete="name" required>
    <label for="a1">Street address <span class="yreq">*</span></label><input id="a1" name="line1" autocomplete="address-line1" required>
    <label for="a2">Apt, suite, etc. (optional)</label><input id="a2" name="line2" autocomplete="address-line2">
    <div class="three">
      <div><label for="ct">City <span class="yreq">*</span></label><input id="ct" name="city" autocomplete="address-level2" required></div>
      <div><label for="st">State <span class="yreq">*</span></label><select id="st" name="state" autocomplete="address-level1" required><option value="">--</option>${Y.STATES.map(s => `<option>${s}</option>`).join('')}</select></div>
      <div><label for="zp">ZIP <span class="yreq">*</span></label><input id="zp" name="zip" autocomplete="postal-code" inputmode="numeric" required></div>
    </div>
    <p class="err" id="yirErr" role="alert" hidden></p>
    <p style="margin:20px 0 0"><button class="yb big" type="submit" style="width:100%">${ready ? 'Continue to secure payment' : 'Reserve my copy'}</button></p>
  </form>
  <p class="ynote">${ready ? 'Next you\'ll pay on Stripe\'s secure checkout page: card, Apple Pay or Google Pay. We never see your card number.' : 'Payments open very soon. Reserve your copy now and we\'ll email you the moment you can buy it.'}</p>
  <p class="ynote">We save your email and address with your order request when you press the button, even if you don't finish paying, so we can help with your order and follow up. See our <a href="/privacy">Privacy Policy</a>.</p>
  <p class="callout"><b>Any problems with your order?</b> Reach out to the team at <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.</p>
</div></div>`;
  return layout(cfg, { title: 'Checkout: 2026 Year in Review | Billiard Action Time', description: 'Buy The Weekly Rack 2026 Year in Review PDF.', path: BUY, body, noindex: true, scripts: ['/yir-checkout.js'] });
}

export function thanksPage(cfg, order, url) {
  const body = `${CSS}<div class="yir"><div class="panel">
  <h1>Thanks! Your Year in Review is ready</h1>
  <p class="lede" style="margin-bottom:0">Download it now. We're also emailing the link to <b>${esc(order.email)}</b>.</p>
  <p style="margin:22px 0 0"><a class="yb big" href="${esc(url)}">Download the PDF</a></p>
  <p class="ynote">Order #${order.id} · $${((order.amount || Y.PRICE_CENTS) / 100).toFixed(2)} · ${Y.DOWNLOAD_LIMIT - order.downloads} of ${Y.DOWNLOAD_LIMIT} downloads left</p>
  <div class="callout">Bookmark this page or keep the email: the link works for up to ${Y.DOWNLOAD_LIMIT} downloads.</div>
  <p class="callout"><b>Any problems with your order?</b> Reach out to the team at <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.</p>
</div></div>`;
  return layout(cfg, { title: 'Thank you | 2026 Year in Review', description: 'Your download is ready.', path: Y.PATH + '/thanks', body, noindex: true });
}

export function messagePage(cfg, h1, msg) {
  return layout(cfg, { title: h1 + ' | 2026 Year in Review', description: h1, path: Y.PATH, noindex: true,
    body: `${CSS}<div class="yir"><div class="panel"><h1>${esc(h1)}</h1><p class="lede">${msg}</p><p><a class="yb" href="${Y.PATH}">Back to the Year in Review</a></p><p class="callout"><b>Any problems with your order?</b> Reach out to the team at <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.</p></div></div>` });
}

export { emailPromoHtml, emailPromoText } from './yirpromo.js';
