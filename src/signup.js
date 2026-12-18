// In-person sign-up (/signup): a big, simple page the owner pulls up on a phone at a pool hall or tournament
// (or people reach by scanning the QR code). Three parts, each with its own Save button and none needing the
// others: daily email, text alerts (phone) and The Weekly Rack by mail (address). It stands alone (no menu,
// pop-up, banner or ads), and "Done · Next person" (or 2 idle minutes after a save) clears it.
// Emails join the daily list with campaign 'in-person' and are counted apart from website sign-ups; phone
// numbers and mailing addresses have their own lists and counts on the admin page.

export const SIGNUP_PATH = '/signup';
export const IN_PERSON = 'in-person';
export const SIGNUP_QR_PATH = '/signup/qr';
import { STATE_NAMES } from './normalize.js';
import { cleanMailAddress } from './mailclub.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// US phone number -> 10 digits, or null if it isn't one.
export function cleanPhone(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? d : null;
}
export const formatPhone = d => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;

// Each part of the sign-up page saves on its own: b.kind is 'email', 'phone' or 'address'.
// Returns { value: { kind, email, name, phone, address } } or { error }.
export function cleanSignup(b = {}) {
  const t = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  const kind = ['email', 'phone', 'address'].includes(b.kind) ? b.kind : 'email';
  const name = t(b.name).slice(0, 80) || null;
  if (kind === 'email') {
    const email = t(b.email).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { error: 'Check the email address and try again' };
    return { value: { kind, email } };
  }
  if (kind === 'phone') {
    const phone = cleanPhone(b.phone);
    if (!phone) return { error: 'Enter a 10-digit phone number' };
    return { value: { kind, phone, name } };
  }
  const r = cleanMailAddress({ name, street: b.street, street2: b.street2, city: b.city, state: b.state, zip: b.zip });
  if (r.error) return { error: r.error };
  return { value: { kind, address: r.value } };
}

export function signupPage() {
  const states = Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Join the Billiard Action Time email</title>
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#0b3d2e">
<link rel="icon" href="/favicon.ico">
<link rel="manifest" href="/signup-email-app.json">
<link rel="apple-touch-icon" href="/icons/signup-email-apple.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="BAT Email">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<style>
  *{box-sizing:border-box}
  html,body{margin:0}
  body{background:#0b3d2e;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;justify-content:center;
    padding:max(20px,env(safe-area-inset-top)) 16px max(28px,env(safe-area-inset-bottom));min-height:100vh;min-height:100dvh}
  .box{width:100%;max-width:480px;text-align:center}
  h1{font-size:28px;margin:4px 0 6px;line-height:1.2}
  .sub{font-size:16px;opacity:.9;margin:0 0 16px;line-height:1.4}
  form.card{display:grid;gap:10px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:16px;padding:16px;margin:0 0 14px;text-align:left}
  .card h2{margin:0;font-size:20px;text-align:center}
  .card .what{margin:-4px 0 2px;font-size:14px;opacity:.85;text-align:center;line-height:1.35}
  input,select{width:100%;font-size:19px;padding:13px;border-radius:10px;border:2px solid #fff;background:#fff;color:#111}
  input[type=email]{font-size:21px;text-align:center}
  input:focus,select:focus{outline:4px solid #f2c94c;outline-offset:2px}
  .row{display:grid;grid-template-columns:2fr 1fr;gap:10px}
  .note{font-size:12px;opacity:.8;margin:-2px 0 0;line-height:1.4;text-align:center}
  button{font-size:20px;font-weight:800;padding:14px;border:0;border-radius:12px;background:#f2c94c;color:#111;cursor:pointer;width:100%}
  button[disabled]{opacity:.6}
  .msg{min-height:1.3em;font-size:16px;font-weight:700;margin:0;text-align:center}
  .err{color:#ffd0d0}
  .card.saved{border-color:#7bd88f;background:rgba(123,216,143,.14)}
  .fields{display:grid;gap:10px}
  .card.saved .fields{display:none}
  .card.saved .msg{font-size:20px}
  .next{background:#fff}
  .fine{font-size:13px;opacity:.75;margin-top:18px;line-height:1.5}
  .fine a{color:#fff}
  .hp{position:absolute;left:-9999px}
</style></head><body>
<main class="box" id="box">
  <h1>🎱 Billiard Action Time</h1>
  <p class="sub">Free. Pick any or all. Each one saves on its own.</p>

  <form class="card" data-kind="email" autocomplete="off" novalidate>
    <h2>📧 Daily pool email</h2>
    <p class="what">Tournaments near you, results and live stream alerts every morning.</p>
    <div class="fields">
      <input type="email" name="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="you@email.com" aria-label="Email address">
      <button type="submit">Save email</button>
    </div>
    <p class="msg" aria-live="polite"></p>
  </form>

  <form class="card" data-kind="phone" autocomplete="off" novalidate>
    <h2>📱 Text alerts</h2>
    <p class="what">A text when there's big pool news.</p>
    <div class="fields">
      <input name="phone" type="tel" inputmode="tel" maxlength="20" placeholder="Phone number" aria-label="Phone number">
      <input name="name" maxlength="80" placeholder="Your name (optional)" aria-label="Your name" autocapitalize="words">
      <p class="note">By saving your number you agree to get occasional texts from Billiard Action Time. Msg &amp; data rates may apply. Reply STOP to stop.</p>
      <button type="submit">Save phone number</button>
    </div>
    <p class="msg" aria-live="polite"></p>
  </form>

  <form class="card" data-kind="address" autocomplete="off" novalidate>
    <h2>📬 The Weekly Rack by mail</h2>
    <p class="what">Our printed pool newsletter in your mailbox every week: big results and what's coming up.</p>
    <div class="fields">
      <input name="name" maxlength="80" placeholder="Full name" aria-label="Full name" autocapitalize="words">
      <input name="street" maxlength="120" placeholder="Street address" aria-label="Street address">
      <input name="street2" maxlength="60" placeholder="Apt, suite, unit (optional)" aria-label="Apt, suite or unit">
      <input name="city" maxlength="60" placeholder="City" aria-label="City" autocapitalize="words">
      <div class="row"><select name="state" aria-label="State"><option value="">State</option>${states}</select>
        <input name="zip" inputmode="numeric" maxlength="10" placeholder="ZIP" aria-label="ZIP code"></div>
      <button type="submit">Save mailing address</button>
    </div>
    <p class="msg" aria-live="polite"></p>
  </form>

  <div class="hp" aria-hidden="true"><input id="website" tabindex="-1" autocomplete="off"></div>
  <button type="button" class="next" id="next">Done · Next person</button>
  <p class="fine"><a href="/signup/qr">Show the QR code</a></p>
  <p class="fine">We only use what you give us to send you Billiard Action Time emails, texts and mail. We never sell or share it. To stop, reply "unsubscribe" to any email or STOP to any text.</p>
</main>
<script src="/signup.js" defer></script>
</body></html>`;
}

// The QR screen (/signup/qr). Saved to the owner's home screen it opens like an app (signup-app.json):
// a big QR code that people scan with their own phone camera, which opens /signup on their phone.
// The QR image is a fixed file (public/signup-qr.svg) for https://billiardactiontime.com/signup.
export function signupQrPage() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>BAT Sign-up</title>
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#0b3d2e">
<link rel="manifest" href="/signup-app.json">
<link rel="icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/icons/signup-qr-apple.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="BAT Sign-up">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<style>
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%}
  body{background:#0b3d2e;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:center;
    padding:max(20px,env(safe-area-inset-top)) 16px max(20px,env(safe-area-inset-bottom));min-height:100vh;min-height:100dvh}
  .box{width:100%;max-width:520px;text-align:center}
  h1{font-size:28px;margin:0 0 6px;line-height:1.2}
  .sub{font-size:18px;opacity:.92;margin:0 0 18px;line-height:1.4}
  .qr{background:#fff;border-radius:18px;padding:14px;margin:0 auto;width:min(86vw,54vh,440px)}
  .qr img{display:block;width:100%;height:auto;image-rendering:pixelated}
  .steps{font-size:18px;font-weight:700;margin:18px 0 6px}
  .url{font-size:16px;opacity:.85;margin:0 0 18px}
  a.btn{display:inline-block;font-size:18px;font-weight:800;padding:14px 20px;border-radius:12px;background:#f2c94c;color:#111;text-decoration:none}
</style></head><body>
<main class="box">
  <h1>🎱 Get the free daily pool email</h1>
  <p class="sub">Tournaments near you, results and live stream alerts.</p>
  <div class="qr"><img src="/signup-qr.svg" alt="QR code to sign up at billiardactiontime.com/signup" width="450" height="450"></div>
  <p class="steps">📷 Point your phone camera here and tap the link</p>
  <p class="url">or go to <b>billiardactiontime.com/signup</b></p>
  <a class="btn" href="/signup">Type your email on this phone instead</a>
</main>
<script src="/signup-qr.js" defer></script>
</body></html>`;
}
