// In-person email sign-up (/signup): a big, simple page the owner pulls up on a phone or tablet at a pool hall
// or tournament and hands to someone to type their email. It stands alone (no menu, pop-up, banner or ads) so
// nobody wanders off it, and after each sign-up it clears itself for the next person.
// Sign-ups are saved to the same subscriber list (so they get the daily email) with campaign 'in-person',
// and the admin counts show them as their own number, separate from website sign-ups.

export const SIGNUP_PATH = '/signup';
export const IN_PERSON = 'in-person';
export const SIGNUP_QR_PATH = '/signup/qr';

export function signupPage() {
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
  html,body{margin:0;height:100%}
  body{background:#0b3d2e;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:center;padding:20px 16px}
  .box{width:100%;max-width:480px;text-align:center}
  .ball{font-size:64px;line-height:1}
  h1{font-size:30px;margin:12px 0 6px;line-height:1.2}
  .sub{font-size:18px;opacity:.9;margin:0 0 22px;line-height:1.45}
  form{display:grid;gap:12px}
  input[type=email]{width:100%;font-size:22px;padding:16px;border-radius:12px;border:2px solid #fff;background:#fff;color:#111;text-align:center}
  input[type=email]:focus{outline:4px solid #f2c94c;outline-offset:2px}
  button{font-size:22px;font-weight:800;padding:16px;border:0;border-radius:12px;background:#f2c94c;color:#111;cursor:pointer}
  button[disabled]{opacity:.6}
  .msg{min-height:1.4em;font-size:18px;font-weight:700;margin:14px 0 0}
  .err{color:#ffd0d0}
  .done{display:none}
  .done .check{font-size:80px;line-height:1}
  .done h2{font-size:30px;margin:10px 0 6px}
  .fine{font-size:13px;opacity:.75;margin-top:24px;line-height:1.5}
  .hp{position:absolute;left:-9999px}
  .shown .ask{display:none}
  .shown .done{display:block}
</style></head><body>
<main class="box" id="box">
  <div class="ask">
    <div class="ball">🎱</div>
    <h1>Get the daily pool email</h1>
    <p class="sub">Tournaments near you, results and live stream alerts every morning. Free. Unsubscribe any time.</p>
    <form id="f" autocomplete="off" novalidate>
      <input type="email" name="email" id="email" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="you@email.com" aria-label="Email address" required>
      <div class="hp" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
      <button type="submit" id="go">Sign me up</button>
    </form>
    <p class="msg" id="msg" aria-live="polite"></p>
  </div>
  <div class="done" aria-live="polite">
    <div class="check">✅</div>
    <h2 id="doneTitle">You're in!</h2>
    <p class="sub">Watch for the Billiard Action Time email tomorrow morning. Check your spam folder if it isn't there.</p>
  </div>
  <p class="fine"><a href="/signup/qr" style="color:#fff">Show the QR code</a></p>
  <p class="fine">We only use your email to send the Billiard Action Time email. We never sell or share it. To stop, reply "unsubscribe" to any email.</p>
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
