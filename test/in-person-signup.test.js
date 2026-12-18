import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { openDb, addSubscriber, listSubscribers, summary, visitBreakdown, listPhones, listMailAddresses } from '../src/db.js';
import { getConfig } from '../src/config.js';
import { listLine } from '../src/maillist.js';

test('in-person sign-ups join the daily list but are counted on their own', async () => {
  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inperson-')), 't.db'));
  addSubscriber(db, 'web@x.com', 'popup');
  const server = createApp(db, getConfig({ ADMIN_TOKEN: 'x'.repeat(24), PUBLIC_URL: 'http://127.0.0.1:3000', PORT: '0' }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = body => fetch(base + '/api/signup-in-person', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const page = await fetch(base + '/signup');
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Save email/);
    assert.match(html, /Save phone number/);
    assert.match(html, /Save mailing address/);
    assert.match(html, /noindex/);
    assert.ok(!html.includes('email-popup.js'));   // no pop-up on the hand-over page

    const qr = await (await fetch(base + '/signup/qr')).text();
    assert.match(qr, /signup-qr\.svg/);
    assert.match(qr, /rel="manifest" href="\/signup-app\.json"/);
    for (const f of ['/signup-qr.svg', '/signup-app.json', '/signup.js', '/signup-qr.js']) assert.equal((await fetch(base + f)).status, 200, f);
    assert.equal((await (await fetch(base + '/signup-app.json')).json()).start_url, '/signup/qr');

    assert.match(html, /rel="manifest" href="\/signup-email-app\.json"/);   // its own home-screen app
    assert.equal((await (await fetch(base + '/signup-email-app.json')).json()).start_url, '/signup?app=email');
    assert.equal((await fetch(base + '/signup?app=email')).status, 200);

    assert.equal((await post({ email: 'nope' })).status, 400);
    let r = await post({ email: ' Pat@Pool.com ' });
    assert.deepEqual(await r.json(), { ok: true, already: false });
    r = await post({ email: 'pat@pool.com' });
    assert.equal((await r.json()).already, true);
    // phone and mailing address each save on their own, no email needed
    assert.match((await (await post({ kind: 'phone', phone: '555' })).json()).error, /phone/);
    assert.match((await (await post({ kind: 'address', street: '1 Main St' })).json()).error, /name/);
    assert.match((await (await post({ kind: 'address', name: 'Sam', street: '1 Main St', city: 'Flint', state: 'MI', zip: '12' })).json()).error, /ZIP/);
    r = await post({ kind: 'phone', phone: '+1 (313) 555-0199', name: 'Pat Cue' });
    assert.deepEqual(await r.json(), { ok: true });
    r = await post({ kind: 'address', name: 'Pat Cue', street: '12 Rack Rd', city: 'Detroit', state: 'MI', zip: '48201' });
    assert.deepEqual(await r.json(), { ok: true });
    await post({ kind: 'phone', phone: '313-555-0199' });   // same number again: one row
    r = await post({ email: 'web@x.com' });
    assert.equal((await r.json()).already, true);   // already on the list from the website: stays a website sign-up
    await post({ email: 'bot@spam.com', website: 'http://spam' });   // honeypot
    for (let i = 0; i < 15; i++) assert.equal((await post({ email: `p${i}@pool.com` })).status, 200);   // many from one phone is fine
  } finally { server.close(); }

  const emails = listSubscribers(db).map(s => s.email);
  assert.ok(emails.includes('pat@pool.com'));   // gets the daily email
  assert.ok(!emails.includes('bot@spam.com'));
  assert.equal(emails.length, 17);
  assert.ok(!emails.includes('x@pool.com'));   // a failed form saves nothing
  assert.equal(JSON.parse(Buffer.from(listLine(db, '2026-12-17').split(' ')[2], 'base64')).length, 17);
  const phones = listPhones(db);
  assert.equal(phones.length, 1);
  assert.deepEqual([phones[0].phone, phones[0].name, phones[0].email], ['3135550199', 'Pat Cue', null]);
  const addrs = listMailAddresses(db);
  assert.equal(addrs.length, 1);
  assert.equal(addrs[0].city, 'Detroit');
  const s = summary(db);
  assert.equal(s.subscribers, 1);   // website count leaves in-person out
  assert.equal(s.inPerson, 16);
  assert.equal(s.phones, 1);   // its own count
  assert.equal(s.mailAddresses, 1);
  const v = visitBreakdown(db, { todayStr: new Date().toISOString().slice(0, 10) });   // sign-up days are stored as UTC dates
  assert.equal(v.subscribers, 1);
  assert.equal(v.inPerson, 16);
  assert.equal(v.signups.reduce((a, d) => a + d.signups, 0), 1);
  assert.ok(!v.campaigns.some(c => c.campaign === 'in-person'));
});

test('only the owner can post a tournament; everyone else is told to email', async () => {
  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'post-')), 't.db'));
  const token = 'owner-token-' + 'x'.repeat(20);
  const server = createApp(db, getConfig({ ADMIN_TOKEN: token, PUBLIC_URL: 'http://127.0.0.1:3000', PORT: '0' }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const body = JSON.stringify({ name: 'Friday 9-Ball', date: '2027-01-08', venue: 'Rack Room', city: 'Detroit', state: 'MI' });
  try {
    let r = await fetch(base + '/api/tournaments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(r.status, 403);
    assert.match((await r.json()).error, /billiardactiontime@gmail\.com/);
    r = await fetch(base + '/api/tournaments', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body });
    assert.notEqual(r.status, 403);   // the owner still can (validation may still ask for fields)
  } finally { server.close(); }
});
