// Public announcement page for the Shot Line phone app (/shot-line). The app itself is not public yet:
// it goes out by invite to email subscribers, so this page only shows screenshots and the sign-up form.
// Never link the app's own address from here.
import { layout } from './seo.js';

export const SHOT_LINE_PATH = '/shot-line';

const FEATURES = [
  ['📷', 'Point your phone at the table', 'Use the rear camera live, or open a photo. Tap the four corner pockets and the lines are drawn in the table\'s real perspective.'],
  ['🎯', 'Aim line and ghost ball', 'See exactly where the cue ball has to be at contact, the cut angle in degrees, and how thick to hit it: full, ¾, ½, ¼ or thin.'],
  ['🕳️', 'Picks the easiest pocket', 'Leave Auto on and it finds the most makeable pocket, then shows the object ball\'s path all the way in.'],
  ['↩️', 'Banks and kicks', 'One-rail banks with the into-rail and off-rail angles and the contact point counted in diamonds, plus multi-rail kicks.'],
  ['⚪', 'Where the cue ball goes', 'Choose your speed and where you hit the cue ball (follow, draw, english) and see where it runs after contact, including scratches.'],
  ['🔒', 'Private and works offline', 'Your picture never leaves your phone. Add it to your home screen and it opens full screen, even with no signal in the pool room.']
];

const GALLERY = [['bank-57', 'Bank shot: 57° into the rail and 57° off it, contact 2.5 diamonds from the near end, with the ghost ball for the cue ball.'], ['kick-1-rail', 'One-rail kick: Shot Line finds the spot on the rail to hit so the cue ball comes back to your target.'], ['kick-2-rails', 'Two-rail kick around the ball in the way, with the angle at each rail.'], ['kick-3-rails', 'Three-rail kick: the numbered rings show each rail in order.'], ['kick-4-rails', 'Four-rail kick that goes the long way around.'], ['kick-5-rails', 'Five-rail kick. Tap Solution to flip through the other ways to get there.'], ['kick-6-rails', 'Six-rail zig-zag down the table to the end spot.'], ['kick-7-rails', 'Seven-rail kick: as many rails as you want, up to 10.'], ['no-bank', 'It tells you straight when there is no makeable one-rail bank, so you don\'t waste the shot.']];
const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function shotLinePage(cfg) {
  const body = `<div class="sl-page">
  <section class="sl-hero">
    <div class="sl-hero-txt">
      <p class="sl-kicker">Coming soon · Invite only</p>
      <h1>Shot Line: aim any shot with your phone</h1>
      <p class="sl-soon"><b>Coming soon.</b> Shot Line isn't released yet. Join the invite list now and we'll email your invite the day it comes out.</p>
      <p class="lead">Point your camera at the table and Shot Line draws the aim line, the ghost ball, the cut angle and the cue ball's path. Built by the Billiard Action Time team.</p>
      <p class="sl-invite-note"><b>It's invite only.</b> When it's released, invites go out by email, and only to people who signed up. Nothing is sent today: you'll hear from us on release day.</p>
      <a class="btn btn-gold" href="#invite">Join the invite list →</a>
    </div>
    <figure class="sl-phone"><img src="/sponsors/shot-line-real-bank-57.jpg" width="540" height="985" alt="Shot Line on a phone in a pool room: a bank shot 57 degrees into and off the rail, with the ghost ball"></figure>
  </section>

  <section class="sec" id="examples">
    <h2>See what it looks like</h2>
    <p class="muted">Real screenshots from a phone in a pool room: point it at the table, tap your balls, and the lines are drawn right on the picture.</p>
    <div class="sl-gallery">${GALLERY.map(([f, cap]) => `<figure><img src="/sponsors/shot-line-real-${f}.jpg" width="540" height="985" loading="lazy" alt="Shot Line screenshot. ${esc(cap)}"><figcaption>${esc(cap)}</figcaption></figure>`).join('')}</div>
  </section>

  <section class="sec">
    <h2>What it does</h2>
    <div class="sl-feats">${FEATURES.map(([ic, h, p]) => `<div class="card sl-feat"><div class="sl-ic" aria-hidden="true">${ic}</div><h3>${h}</h3><p class="muted">${p}</p></div>`).join('')}</div>
  </section>

  <section class="sec">
    <h2>See it on a real shot</h2>
    <div class="sl-shots">
      <figure><img src="/sponsors/shot-line-straight.jpg" width="780" height="610" loading="lazy" alt="Shot Line straight-in shot: aim line from the cue ball to the ghost ball and the object ball's path to the corner pocket"><figcaption><b>Straight shot.</b> Cue ball to ghost ball, then the object ball into the far-left corner: a 23° cut to the left.</figcaption></figure>
      <figure><img src="/sponsors/shot-line-bank.jpg" width="780" height="610" loading="lazy" alt="Shot Line bank shot: pink bank line off the side rail into the far-right corner, 66 degrees into and off the rail"><figcaption><b>Bank shot.</b> 66° into the rail and 66° off it, contact 6.2 diamonds up the left rail, into the far-right corner.</figcaption></figure>
    </div>
  </section>

  <section class="sec sl-signup" id="invite">
    <h2>Join the invite list</h2>
    <p><b>Shot Line is coming soon and isn't released yet.</b> Sign up now to save your spot. We'll email your invite when it comes out, and only to people on this list. Shot Line is free, and we'll only email you about Shot Line.</p>
    <form class="sub-form sl-form" data-invite-form data-spot="invite-page"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-green" type="submit">Save my spot</button></form>
    <p class="sub-msg" data-invite-msg aria-live="polite"></p>
    
  </section>
</div>`;
  return layout(cfg, {
    title: 'Shot Line: Pool Aiming App for Your Phone (Coming Soon, Invite Only) | Billiard Action Time',
    description: 'Shot Line uses your phone camera to draw the aim line, ghost ball, cut angle, banks and cue ball path on a real pool table. Coming soon and invite only: join the list to get yours.',
    path: SHOT_LINE_PATH, body, ogImage: cfg.publicUrl + '/sponsors/shot-line-straight.jpg', scripts: ['/shot-line-invite.js']
  });
}
