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

export function shotLinePage(cfg) {
  const body = `<div class="sl-page">
  <section class="sl-hero">
    <div class="sl-hero-txt">
      <p class="sl-kicker">New app · Invite only</p>
      <h1>Shot Line: aim any shot with your phone</h1>
      <p class="lead">Point your camera at the table and Shot Line draws the aim line, the ghost ball, the cut angle and the cue ball's path. Built by the Billiard Action Time team.</p>
      <p class="sl-invite-note"><b>It's invite only.</b> When it's released, invites go out by email, and only to people who signed up. Sign up below to get yours.</p>
      <a class="btn btn-gold" href="#invite">Get my invite →</a>
    </div>
    <figure class="sl-phone"><img src="/sponsors/shot-line-phone.jpg" width="390" height="664" alt="Shot Line on a phone: a 9-foot table with the aim line to the far-left corner, the ghost ball, and a 23 degree cut to the left"></figure>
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
    <h2>Get your invite</h2>
    <p>Shot Line is free. Invites go out by email when it's released, and only to people who sign up here. We'll only email you about Shot Line.</p>
    <form class="sub-form sl-form" data-invite-form data-spot="invite-page"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-green" type="submit">Send me the invite</button></form>
    <p class="sub-msg" data-invite-msg aria-live="polite"></p>
    
  </section>
</div>`;
  return layout(cfg, {
    title: 'Shot Line: Pool Aiming App for Your Phone (Invite Only) | Billiard Action Time',
    description: 'Shot Line uses your phone camera to draw the aim line, ghost ball, cut angle, banks and cue ball path on a real pool table. Invite only: sign up to get yours.',
    path: SHOT_LINE_PATH, body, ogImage: cfg.publicUrl + '/sponsors/shot-line-straight.jpg', scripts: ['/shot-line-invite.js']
  });
}
