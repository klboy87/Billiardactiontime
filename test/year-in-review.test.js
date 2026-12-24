import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getConfig } from '../src/config.js';
import * as Y from '../src/yearinreview.js';

const UA = { 'user-agent': 'Mozilla/5.0 (iPhone) Safari', 'content-type': 'application/json' };
const GOOD = { email: 'Pat@Example.com', name: 'Pat Doe', line1: '12 Oak St', line2: '', city: 'Flint', state: 'MI', zip: '48502' };

function start(env, stripeCalls = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yir-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: 'admintok', PUBLIC_URL: 'https://example.test', PORT: '0', ...env });
  const fetchFn = async (url, opts = {}) => {
    stripeCalls.push({ url, method: opts.method, body: opts.body, auth: opts.headers?.authorization });
    if (String(url).endsWith('/checkout/sessions')) return new Response(JSON.stringify({ id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' }), { status: 200 });
    if (String(url).includes('/checkout/sessions/cs_test_123')) return new Response(JSON.stringify({ id: 'cs_test_123', payment_status: 'paid', amount_total: 1999, metadata: { order: '1', product: 'yir2026' }, client_reference_id: '1' }), { status: 200 });
    return new Response('{}', { status: 200 });
  };
  const server = createApp(db, cfg, { fetchFn });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, db, base: `http://127.0.0.1:${server.address().port}` })));
}

test('the form needs an email and a full address', () => {
  assert.deepEqual(Y.validateOrder({ ...GOOD, email: 'nope' }).error, ['email']);
  assert.deepEqual(Y.validateOrder({ ...GOOD, line1: '', zip: '123' }).error.sort(), ['line1', 'zip']);
  assert.equal(Y.validateOrder(GOOD).value.email, 'pat@example.com');
});

test('order is saved before payment, even when payments are off', async () => {
  const { server, db, base } = await start({});
  try {
    let r = await fetch(base + '/api/yir/order', { method: 'POST', headers: UA, body: JSON.stringify({ ...GOOD, city: '' }) });
    assert.equal(r.status, 400);
    r = await fetch(base + '/api/yir/order', { method: 'POST', headers: UA, body: JSON.stringify(GOOD) });
    assert.deepEqual(await r.json(), { saved: true, waiting: true });
    const o = Y.listOrders(db)[0];
    assert.equal(o.email, 'pat@example.com'); assert.equal(o.line1, '12 Oak St'); assert.equal(o.paidAt, null);
    const page = await (await fetch(base + '/year-in-review', { headers: UA })).text();
    assert.match(page, /locked until you're in/); assert.match(page, /\$19\.99/);
    assert.match(await (await fetch(base + '/year-in-review/checkout', { headers: UA })).text(), /Reserve my copy/);
  } finally { server.close(); }
});

test('with Stripe on: checkout, paid confirmation, then 5 downloads', async () => {
  const key = crypto.randomBytes(32).toString('hex');
  const calls = [];
  const { server, db, base } = await start({ STRIPE_SECRET_KEY: 'rk_test_51Abc-DEF_ghi-123', YIR_PDF_KEY: key }, calls);
  try {
    // the real encrypted file needs the real key; for the test, swap in a small PDF encrypted with this key
    const encFile = new URL('../content/yir/year-in-review-2026.pdf.enc', import.meta.url);
    const orig = fs.readFileSync(encFile);
    const { encryptPdf } = await import('../src/practiceprogram.js');
    fs.writeFileSync(encFile, encryptPdf(Buffer.from('%PDF-1.4 test'), key));
    try {
      let r = await fetch(base + '/api/yir/order', { method: 'POST', headers: UA, body: JSON.stringify(GOOD) });
      const j = await r.json();
      assert.equal(j.url, 'https://checkout.stripe.com/c/pay/cs_test_123');
      const body = new URLSearchParams(calls[0].body);
      assert.equal(body.get('line_items[0][price_data][unit_amount]'), '1999');
      assert.equal(body.get('customer_email'), 'pat@example.com');
      assert.equal(body.get('line_items[0][price_data][product_data][tax_code]'), 'txcd_10303100');
      assert.equal(body.get('metadata[order]'), '1');
      assert.equal(calls[0].auth, 'Bearer rk_test_51Abc-DEF_ghi-123');
      const thanks = await (await fetch(base + '/year-in-review/thanks?session_id=cs_test_123', { headers: UA })).text();
      assert.match(thanks, /Your Year in Review is ready/);
      const o = Y.getOrder(db, 1);
      assert.ok(o.paid_at && o.token); assert.equal(o.amount, 1999);
      for (let i = 0; i < Y.DOWNLOAD_LIMIT; i++) {
        r = await fetch(base + '/download/year-in-review?t=' + o.token, { headers: UA });
        assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf');
      }
      r = await fetch(base + '/download/year-in-review?t=' + o.token, { headers: UA });
      assert.equal(r.status, 410);
      assert.equal((await fetch(base + '/download/year-in-review?t=bad', { headers: UA })).status, 404);
    } finally { fs.writeFileSync(encFile, orig); }
  } finally { server.close(); }
});

test('webhook signature check', () => {
  const raw = Buffer.from('{"type":"checkout.session.completed"}');
  const t = 1_800_000_000;
  const sig = crypto.createHmac('sha256', 'whsec_x').update(`${t}.`).update(raw).digest('hex');
  assert.ok(Y.verifyWebhook(raw, `t=${t},v1=${sig}`, 'whsec_x', t));
  assert.ok(!Y.verifyWebhook(raw, `t=${t},v1=${sig}`, 'whsec_y', t));
  assert.ok(!Y.verifyWebhook(raw, `t=${t},v1=${sig}`, 'whsec_x', t + 1000));
});

test('email box clicks and opens are counted for the admin', async () => {
  const { server, base } = await start({});
  try {
    const r = await fetch(base + '/go/yir?src=email-daily', { headers: UA, redirect: 'manual' });
    assert.equal(r.status, 302); assert.match(r.headers.get('location'), /^\/year-in-review\?/);
    const sl = await fetch(base + '/yir/fb', { headers: UA, redirect: 'manual' });
    assert.equal(sl.status, 302); assert.match(sl.headers.get('location'), /utm_source=facebook/);
    assert.equal((await fetch(base + '/yir', { headers: UA, redirect: 'manual' })).status, 302);
    const px = await fetch(base + '/e/o.gif?m=daily&d=2026-12-22', { headers: UA });
    assert.equal(px.headers.get('content-type'), 'image/gif');
    await fetch(base + '/api/track-out', { method: 'POST', headers: UA, body: JSON.stringify({ kind: 'yir-banner', page: '/' }) });
    const a = await (await fetch(base + '/api/admin/yir', { headers: { ...UA, authorization: 'Bearer admintok' } })).json();
    assert.equal(a.email.allTime.clicks, 1); assert.equal(a.banner.allTime.clicks, 1); assert.equal(a.bannerHome.allTime.clicks, 1); assert.equal(a.bannerOther.allTime.clicks, 0); assert.equal(a.social.allTime.clicks, 2);
    assert.equal(a.opens[0].kind, 'daily'); assert.equal(a.opens[0].opens, 1);
    assert.equal((await fetch(base + '/api/admin/yir', { headers: UA })).status, 401);
    const pv = await (await fetch(base + '/api/admin/page-views', { headers: { ...UA, authorization: 'Bearer admintok' } })).json();
    assert.ok(Array.isArray(pv.pages));
  } finally { server.close(); }
});

test('launch deal: $15.99 only through the deal link, first 20 paid orders only', async () => {
  const calls = [];
  const { server, db, base } = await start({ STRIPE_SECRET_KEY: 'rk_test_51Abc-DEF_ghi-123' }, calls);
  try {
    // the email link carries the deal to the sales page
    let r = await fetch(base + '/go/yir?src=email-launch&deal=first20', { headers: UA, redirect: 'manual' });
    assert.match(r.headers.get('location'), /^\/year-in-review\?deal=first20&utm_source=email-launch/);
    let page = await (await fetch(base + '/year-in-review?deal=first20', { headers: UA })).text();
    assert.match(page, /20 of 20 left/); assert.match(page, /\$15\.99/); assert.match(page, /checkout\?deal=first20/);
    assert.doesNotMatch(await (await fetch(base + '/year-in-review', { headers: UA })).text(), /15\.99/);
    assert.match(await (await fetch(base + '/year-in-review/checkout?deal=first20', { headers: UA })).text(), /name="deal" value="first20"/);
    // deal order -> Stripe gets 1599; normal order -> 1999
    await fetch(base + '/api/yir/order', { method: 'POST', headers: UA, body: JSON.stringify({ ...GOOD, deal: 'first20' }) });
    await fetch(base + '/api/yir/order', { method: 'POST', headers: UA, body: JSON.stringify(GOOD) });
    assert.equal(new URLSearchParams(calls[0].body).get('line_items[0][price_data][unit_amount]'), '1599');
    assert.equal(new URLSearchParams(calls[0].body).get('metadata[deal]'), 'first20');
    assert.equal(new URLSearchParams(calls[1].body).get('line_items[0][price_data][unit_amount]'), '1999');
    // 20 paid deal orders close it
    for (let i = 0; i < 20; i++) db.prepare("INSERT INTO yir_orders (email,name,line1,city,state,zip,promo,paid_at,amount) VALUES ('a@b.co','A','1 St','X','MI','48000','first20',datetime('now'),1599)").run();
    assert.equal(Y.dealLeft(db), 0); assert.equal(Y.dealOpen(db), false);
    page = await (await fetch(base + '/year-in-review?deal=first20', { headers: UA })).text();
    assert.match(page, /launch deal is over/);
    await fetch(base + '/api/yir/order', { method: 'POST', headers: UA, body: JSON.stringify({ ...GOOD, deal: 'first20' }) });
    assert.equal(new URLSearchParams(calls[2].body).get('line_items[0][price_data][unit_amount]'), '1999');
    assert.equal(Y.dealOpen(db, Date.parse('2027-01-02T00:00:00Z')), false);
  } finally { server.close(); }
});

test('robots.txt lets Google open /go/ links so it sees their noindex header', async () => {
  const { server, base } = await start({});
  try {
    const txt = await (await fetch(base + '/robots.txt')).text();
    assert.doesNotMatch(txt, /Disallow: \/go\//); assert.match(txt, /Disallow: \/api\//); assert.match(txt, /Allow: \/api\/tournaments\/\*\/flyer/);
    const r = await fetch(base + '/go/yir?src=email', { headers: UA, redirect: 'manual' });
    assert.equal(r.status, 302); assert.equal(r.headers.get('x-robots-tag'), 'noindex');
  } finally { server.close(); }
});
