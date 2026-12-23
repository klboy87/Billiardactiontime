// The Weekly Rack 2026 Year in Review: a $19.99 PDF sold through Stripe Checkout.
// - The buyer enters an email and a full address on our checkout page. That order request is saved FIRST,
//   whether or not they finish paying (the page tells them so), and shows on the admin dashboard.
// - Then they go to Stripe's hosted checkout (STRIPE_SECRET_KEY, set only on Railway). We never see card numbers.
// - When Stripe says the session is paid (the thank-you page checks it, and the optional webhook with
//   STRIPE_WEBHOOK_SECRET does too), the order gets a download link: up to DOWNLOAD_LIMIT downloads.
// - The link is shown on the thank-you page and emailed through Resend (the same mailer as the practice program).
// - The PDF is stored encrypted in the public repo (content/yir/year-in-review-2026.pdf.enc), opened with YIR_PDF_KEY.
import crypto from 'node:crypto';

export const PRICE_CENTS = 1999;
export const DOWNLOAD_LIMIT = 3;
export const HELP = 'Any problems with your order? Reach out to the team at billiardactiontime@gmail.com.';
export const PRODUCT = 'yir2026';
export const PRODUCT_NAME = 'The Weekly Rack: 2026 Year in Review (PDF)';
export const PATH = '/year-in-review';
// Launch deal for email subscribers: $15.99 for the first 20 paid orders, until Dec 31, 2026, 11:59 PM Eastern.
// It only applies to people who arrive through a deal link (?deal=first20). Counted from paid orders, so the 20th sale closes it.
export const DEAL = { code: 'first20', cents: 1599, limit: 20, ends: '2027-01-01T05:00:00Z', endsLabel: 'December 31' };
export function dealLeft(db) {
  const n = db.prepare("SELECT COUNT(*) n FROM yir_orders WHERE promo = ? AND paid_at IS NOT NULL AND amount = ?").get(DEAL.code, DEAL.cents).n;
  return Math.max(0, DEAL.limit - n);
}
export const dealOpen = (db, now = Date.now()) => now < Date.parse(DEAL.ends) && dealLeft(db) > 0;
const REPLY_TO = 'billiardactiontime@gmail.com';

export const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');

export function initTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS yir_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL, name TEXT NOT NULL, line1 TEXT NOT NULL, line2 TEXT, city TEXT NOT NULL, state TEXT NOT NULL, zip TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), checkout_at TEXT, session_id TEXT, paid_at TEXT, amount INTEGER,
    token TEXT UNIQUE, downloads INTEGER NOT NULL DEFAULT 0, last_download_at TEXT, blocked INTEGER NOT NULL DEFAULT 0,
    emailed_at TEXT, email_error TEXT, email_tries INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS yir_orders_email ON yir_orders(email);
  CREATE INDEX IF NOT EXISTS yir_orders_session ON yir_orders(session_id);`);
  try { db.exec('ALTER TABLE yir_orders ADD COLUMN promo TEXT'); } catch {}   // which deal link the buyer came through
}

const s = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// Checks the checkout form. Every field but line2 is required.
export function validateOrder(b) {
  const o = { email: s(b?.email, 200).toLowerCase(), name: s(b?.name, 100), line1: s(b?.line1, 150), line2: s(b?.line2, 150),
    city: s(b?.city, 80), state: s(b?.state, 2).toUpperCase(), zip: s(b?.zip, 10),
    promo: String(b?.deal || '').toLowerCase() === DEAL.code ? DEAL.code : null };
  const missing = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(o.email)) missing.push('email');
  for (const k of ['name', 'line1', 'city']) if (o[k].length < 2) missing.push(k);
  if (!STATES.includes(o.state)) missing.push('state');
  if (!/^\d{5}(-\d{4})?$/.test(o.zip)) missing.push('zip');
  return missing.length ? { error: missing } : { value: o };
}

export function saveOrder(db, o) {
  return Number(db.prepare('INSERT INTO yir_orders (email, name, line1, line2, city, state, zip, promo) VALUES (?,?,?,?,?,?,?,?)')
    .run(o.email, o.name, o.line1, o.line2 || null, o.city, o.state, o.zip, o.promo && dealOpen(db) ? o.promo : null).lastInsertRowid);
}
export const getOrder = (db, id) => db.prepare('SELECT * FROM yir_orders WHERE id = ?').get(Number(id) || 0);

const form = obj => new URLSearchParams(obj).toString();
async function stripe(fetchFn, key, method, path, body) {
  const r = await fetchFn('https://api.stripe.com/v1' + path, {
    method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' }, body: body ? form(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Stripe said ${r.status}: ${j?.error?.message || 'error'}`);
  return j;
}

// Starts Stripe Checkout for a saved order and returns the page to send the buyer to.
export async function startCheckout(db, fetchFn, key, publicUrl, order) {
  const deal = order.promo === DEAL.code && dealOpen(db);
  if (order.promo && !deal) db.prepare('UPDATE yir_orders SET promo = NULL WHERE id = ?').run(order.id);
  const session = await stripe(fetchFn, key, 'POST', '/checkout/sessions', {
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': String(deal ? DEAL.cents : PRICE_CENTS),
    'line_items[0][price_data][product_data][name]': PRODUCT_NAME,
    'line_items[0][price_data][product_data][description]': deal ? '50-page digital magazine, instant download. Launch price for the first 20 buyers.' : '50-page digital magazine, instant download',
    // Stripe tax category (required by Stripe Managed Payments, which handles sales tax): downloadable digital magazine, one-time, permanent rights
    'line_items[0][price_data][product_data][tax_code]': 'txcd_10303100',
    customer_email: order.email,
    client_reference_id: String(order.id),
    'metadata[order]': String(order.id),
    'metadata[product]': PRODUCT,
    ...(deal ? { 'metadata[deal]': DEAL.code } : {}),
    'payment_intent_data[description]': PRODUCT_NAME,
    allow_promotion_codes: 'true',
    success_url: `${publicUrl}${PATH}/thanks?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${publicUrl}${PATH}/checkout?canceled=1${deal ? '&deal=' + DEAL.code : ''}`
  });
  db.prepare("UPDATE yir_orders SET session_id = ?, checkout_at = datetime('now') WHERE id = ?").run(session.id, order.id);
  return session.url;
}

export const getSession = (fetchFn, key, id) => stripe(fetchFn, key, 'GET', '/checkout/sessions/' + encodeURIComponent(id));

// Marks the order paid if the Stripe session really is paid and is for this product. Safe to call twice.
// Returns the order row (with its download token) or null.
export function markPaid(db, session) {
  if (!session || session.payment_status !== 'paid' || session.metadata?.product !== PRODUCT) return null;
  const order = getOrder(db, session.metadata.order || session.client_reference_id);
  if (!order) return null;
  if (!order.paid_at) {
    db.prepare("UPDATE yir_orders SET paid_at = datetime('now'), amount = ?, session_id = ?, token = COALESCE(token, ?) WHERE id = ? AND paid_at IS NULL")
      .run(Number(session.amount_total) || PRICE_CENTS, session.id, crypto.randomBytes(18).toString('base64url'), order.id);
  }
  return getOrder(db, order.id);
}

// Stripe webhook signature: header "t=<unix>,v1=<hex hmac-sha256 of `${t}.${raw body}`>".
export function verifyWebhook(raw, header, secret, nowSec = Math.floor(Date.now() / 1000), tolerance = 300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(',').map(p => p.split('=')).filter(p => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = String(header).split(',').filter(p => p.trim().startsWith('v1=')).map(p => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || Math.abs(nowSec - t) > tolerance || !sigs.length) return false;
  const want = crypto.createHmac('sha256', secret).update(`${t}.`).update(raw).digest();
  return sigs.some(sig => { const got = Buffer.from(sig, 'hex'); return got.length === want.length && crypto.timingSafeEqual(got, want); });
}

// A download: 'ok', 'used' (limit reached) or 'missing'.
export function useDownload(db, token, nowIso = new Date().toISOString()) {
  const row = db.prepare('SELECT * FROM yir_orders WHERE token = ? AND paid_at IS NOT NULL').get(String(token || ''));
  if (!row) return { status: 'missing' };
  if (row.downloads >= DOWNLOAD_LIMIT) {
    db.prepare('UPDATE yir_orders SET blocked = blocked + 1 WHERE id = ?').run(row.id);
    return { status: 'used', row };
  }
  db.prepare('UPDATE yir_orders SET downloads = downloads + 1, last_download_at = ? WHERE id = ?').run(nowIso, row.id);
  return { status: 'ok', row: { ...row, downloads: row.downloads + 1 } };
}

export const downloadUrl = (publicUrl, token) => `${publicUrl}/download/year-in-review?t=${token}`;

export function emailContent(order, url) {
  const first = order.name.split(' ')[0];
  const subject = 'Your 2026 Year in Review is ready to download';
  const text = `Thanks for your order, ${first}!

Your copy of The Weekly Rack: 2026 Year in Review is ready.

Download it here:
${url}

This link works for up to ${DOWNLOAD_LIMIT} downloads. Save the PDF to your phone or computer when it opens.

Order #${order.id} · $${(order.amount || PRICE_CENTS) / 100}

Any problems with your order? Just reply, or reach out to the team at billiardactiontime@gmail.com.

See you on the table,
The Billiard Action Time team
https://billiardactiontime.com`;
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;line-height:1.5">
<h1 style="font-size:22px;margin:0 0 12px">Thanks for your order, ${esc(first)}! 🎱</h1>
<p>Your copy of <b>The Weekly Rack: 2026 Year in Review</b> is ready.</p>
<p style="text-align:center;margin:24px 0"><a href="${esc(url)}" style="background-color:#0f7a3d;color:#fff;text-decoration:none;font-weight:bold;padding:14px 26px;border-radius:8px;display:inline-block">Download my Year in Review (PDF)</a></p>
<p style="background-color:#fff4d6;border:1px solid #f0c24b;border-radius:8px;padding:12px"><b>Save it:</b> this link works for up to ${DOWNLOAD_LIMIT} downloads. Save the PDF to your phone or computer when it opens.</p>
<p>Order #${order.id} · $${(order.amount || PRICE_CENTS) / 100}</p>
<p style="background-color:#f0f7f2;border-radius:8px;padding:12px"><b>Any problems with your order?</b> Just reply, or reach out to the team at <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.</p>
<p>See you on the table,<br>The Billiard Action Time team<br><a href="https://billiardactiontime.com">billiardactiontime.com</a></p>
</div>`;
  return { subject, text, html };
}

// Emails the download link for a paid order (once). Records success or the error.
export async function sendOrderEmail(db, mailer, publicUrl, id) {
  const o = getOrder(db, id);
  if (!o || !o.paid_at || !o.token || o.emailed_at || !mailer) return false;
  db.prepare('UPDATE yir_orders SET email_tries = email_tries + 1 WHERE id = ?').run(id);
  try {
    await mailer({ to: o.email, ...emailContent(o, downloadUrl(publicUrl, o.token)) });
    db.prepare("UPDATE yir_orders SET emailed_at = datetime('now'), email_error = NULL WHERE id = ?").run(id);
    return true;
  } catch (e) {
    db.prepare('UPDATE yir_orders SET email_error = ? WHERE id = ?').run(String(e.message).slice(0, 300), id);
    return false;
  }
}
// Paid orders not emailed yet (email service not connected, or a failed send): retry up to 5 times for 14 days.
export async function sendPending(db, mailer, publicUrl) {
  if (!mailer) return 0;
  let n = 0;
  for (const r of db.prepare("SELECT id FROM yir_orders WHERE paid_at IS NOT NULL AND emailed_at IS NULL AND email_tries < 5 AND paid_at > datetime('now','-14 days')").all())
    if (await sendOrderEmail(db, mailer, publicUrl, r.id)) n++;
  return n;
}

export function listOrders(db) {
  return db.prepare(`SELECT id, email, name, line1, line2, city, state, zip, created_at AS createdAt, checkout_at AS checkoutAt, paid_at AS paidAt,
    amount, promo, downloads, emailed_at AS emailedAt, email_error AS emailError FROM yir_orders ORDER BY id DESC LIMIT 2000`).all();
}
export function orderStats(db) {
  const r = db.prepare(`SELECT COUNT(*) requests, COUNT(DISTINCT email) people, SUM(checkout_at IS NOT NULL) toStripe, SUM(paid_at IS NOT NULL) paid,
    COALESCE(SUM(CASE WHEN paid_at IS NOT NULL THEN amount END), 0) cents, SUM(downloads) downloads FROM yir_orders`).get();
  return { requests: Number(r.requests), people: Number(r.people), toStripe: Number(r.toStripe || 0), paid: Number(r.paid || 0), revenue: Number(r.cents) / 100, downloads: Number(r.downloads || 0),
    deal: { left: dealLeft(db), open: dealOpen(db), limit: DEAL.limit, price: DEAL.cents / 100, ends: DEAL.endsLabel } };
}
