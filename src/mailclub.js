// The Weekly Rack by mail (our printed weekly newsletter): a public signup page (/mail-club) that saves a home mailing address, and the
// check for what people type. Addresses are private: they are only shown in the admin panel.
import { layout } from './seo.js';
import { STATE_NAMES, normalizeState, clean } from './normalize.js';

export const MAIL_CLUB_PATH = '/mail-club';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Returns { value } with the cleaned address, or { error } with a message to show the person.
export function cleanMailAddress(b = {}) {
  const name = clean(b.name).slice(0, 80), street = clean(b.street).slice(0, 120), street2 = clean(b.street2).slice(0, 60);
  const city = clean(b.city).slice(0, 60), state = normalizeState(clean(b.state)), zip = clean(b.zip).replace(/\s/g, '');
  const email = clean(b.email).toLowerCase();
  if (name.length < 2) return { error: 'Enter your name' };
  if (street.length < 4 || !/\d/.test(street) && !/p\.?\s*o\.?\s*box/i.test(street)) return { error: 'Enter your street address (house number and street)' };
  if (city.length < 2) return { error: 'Enter your city' };
  if (!state || !STATE_NAMES[state]) return { error: 'Pick your state' };
  if (!/^\d{5}(-?\d{4})?$/.test(zip)) return { error: 'Enter a 5-digit ZIP code' };
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)) return { error: 'Check your email address (or leave it blank)' };
  return { value: { name, street, street2, city, state, zip: zip.length === 9 ? zip.slice(0, 5) + '-' + zip.slice(5) : zip, email, subscribe: !!email && b.subscribe === true } };
}

export function mailClubPage(cfg) {
  const states = Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1]))
    .map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
  const field = (label, input) => `<label style="display:grid;gap:4px;font-weight:600">${label}${input}</label>`;
  const body = `<div class="pagehead"><h1>📬 The Weekly Rack, by Mail</h1><p>Real mail for pool players. Add your address and we'll mail you The Weekly Rack, our printed pool newsletter, every week. Free.</p></div>
  <article class="card" style="padding:20px 22px;line-height:1.6;max-width:640px">
  <h2 style="margin-top:0">What you'll get</h2>
  <ul>
  <li>The week's biggest tournament results and who won what</li>
  <li>Big tournaments and pro events coming up</li>
  <li>A practice drill or tip you can take to the table</li>
  </ul>
  <form data-mail style="display:grid;gap:12px;margin-top:16px" autocomplete="on">
    ${field('Full name', '<input name="name" required maxlength="80" autocomplete="name">')}
    ${field('Street address', '<input name="street" required maxlength="120" autocomplete="address-line1" placeholder="123 Main St">')}
    ${field('Apt, suite, unit <span class="muted" style="font-weight:400">(optional)</span>', '<input name="street2" maxlength="60" autocomplete="address-line2">')}
    ${field('City', '<input name="city" required maxlength="60" autocomplete="address-level2">')}
    <div style="display:grid;grid-template-columns:2fr 1fr;gap:12px">
      ${field('State', `<select name="state" required autocomplete="address-level1"><option value="">Pick one</option>${states}</select>`)}
      ${field('ZIP code', '<input name="zip" required inputmode="numeric" maxlength="10" autocomplete="postal-code" placeholder="12345">')}
    </div>
    ${field('Email <span class="muted" style="font-weight:400">(optional, in case your letter comes back)</span>', '<input name="email" type="email" maxlength="200" autocomplete="email">')}
    <label style="display:flex;gap:8px;align-items:flex-start;font-weight:400"><input type="checkbox" name="subscribe" style="width:auto;margin-top:4px"> Also send me the daily pool tip and tournaments email</label>
    <div style="position:absolute;left:-9999px" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
    <button class="btn btn-green" type="submit">Mail Me The Weekly Rack</button>
  </form>
  <p class="mail-msg" aria-live="polite" style="margin:10px 0 0;min-height:1.2em;font-weight:600"></p>
  <p class="muted" style="font-size:14px;margin-top:14px">US addresses only. We use your address only to mail you the newsletter. We never sell it, share it or show it on the site. To stop getting mail, email <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>. See our <a href="/privacy">Privacy Policy</a>.</p>
  </article>`;
  return layout(cfg, { title: 'Get The Weekly Rack Pool Newsletter by Mail | Billiard Action Time', description: 'Add your mailing address to get The Weekly Rack, the Billiard Action Time printed newsletter, every week: big tournament results, upcoming events and a practice tip.', path: MAIL_CLUB_PATH, body });
}
