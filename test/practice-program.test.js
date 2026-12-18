import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getConfig } from '../src/config.js';
import * as PP from '../src/practiceprogram.js';

const KEY = crypto.randomBytes(32).toString('hex');

function start(env, sent) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: 'admintok', PUBLIC_URL: 'https://example.test', PORT: '0', ...env });
  const fetchFn = async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body), auth: opts.headers.authorization }); return new Response('{"id":"x"}', { status: 200 }); };
  const server = createApp(db, cfg, { fetchFn });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, db, base: `http://127.0.0.1:${server.address().port}` })));
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const UA = { 'user-agent': 'Mozilla/5.0 (iPhone) Safari', 'content-type': 'application/json' };

test('one-time link: works once, again within the grace window, then refuses', () => {
  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')), 't.db'));
  PP.initPracticeTables(db);
  const t = PP.makeLink(db, 'a@b.co', 'owner');
  const t0 = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(PP.useLink(db, t, t0).status, 'ok');
  assert.equal(PP.useLink(db, t, t0 + 60_000).status, 'ok');
  assert.equal(PP.useLink(db, t, t0 + PP.GRACE_MS + 1).status, 'used');
  assert.equal(PP.useLink(db, 'nope', t0).status, 'missing');
  const row = PP.listLinks(db)[0];
  assert.equal(row.downloads, 2); assert.equal(row.blocked, 1); assert.ok(row.downloadedAt);
});

test('encrypted PDF only opens with the right key', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')), 'p.enc');
  const pdf = Buffer.from('%PDF-1.4 hello');
  fs.writeFileSync(f, PP.encryptPdf(pdf, KEY));
  assert.ok(PP.loadPdf(f, KEY).equals(pdf));
  assert.equal(PP.loadPdf(f, crypto.randomBytes(32).toString('hex')), null);
  assert.equal(PP.loadPdf(f, ''), null);
});

test('a new subscriber is emailed a one-time link right away; owner links for the rest', async () => {
  const sent = [];
  const { server, db, base } = await start({ RESEND_API_KEY: 're_test', MAIL_FROM: 'Billiard Action Time <hello@example.test>' }, sent);
  try {
    db.prepare("INSERT INTO subscribers (email) VALUES ('old@list.co')").run();
    const r = await fetch(base + '/api/subscribe', { method: 'POST', headers: UA, body: JSON.stringify({ email: 'New@Player.co', source: 'banner' }) });
    assert.equal(r.status, 200);
    await wait(50);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://api.resend.com/emails');
    assert.deepEqual(sent[0].body.to, ['new@player.co']);
    assert.match(sent[0].body.text, /ONE-TIME download/);
    assert.match(sent[0].body.html, /One-time download/);
    assert.match(sent[0].body.text, /https:\/\/example\.test\/download\/practice-program\?t=[\w-]{20,}/);
    // signing up again doesn't send a second email
    await fetch(base + '/api/subscribe', { method: 'POST', headers: UA, body: JSON.stringify({ email: 'new@player.co' }) });
    await wait(30);
    assert.equal(sent.length, 1);

    const auth = { authorization: 'Bearer admintok', 'content-type': 'application/json' };
    const made = await (await fetch(base + '/api/admin/practice-links/owner', { method: 'POST', headers: auth, body: '{}' })).json();
    assert.deepEqual(made.made.map(m => m.email), ['old@list.co']);
    const again = await (await fetch(base + '/api/admin/practice-links/owner', { method: 'POST', headers: auth, body: '{}' })).json();
    assert.equal(again.made.length, 0);
    const list = await (await fetch(base + '/api/admin/practice-links', { headers: auth })).json();
    assert.equal(list.stats.links, 2); assert.equal(list.stats.emailed, 1); assert.equal(list.emailOn, true);
    assert.equal(list.links.some(l => 'token' in l && l.token), false);
    assert.equal((await fetch(base + '/api/admin/practice-links')).status, 401);
  } finally { server.close(); }
});

test('download route: PDF once, then the used page; not found for bad links', async () => {
  const sent = [];
  const { server, db, base } = await start({ PRACTICE_PDF_KEY: KEY }, sent);
  try {
    // swap the real encrypted file for one made with the test key
    const enc = new URL('../content/practice/program.pdf.enc', import.meta.url);
    const real = fs.readFileSync(enc);
    fs.writeFileSync(enc, PP.encryptPdf(Buffer.from('%PDF-1.4 test'), KEY));
    try {
      const t = PP.makeLink(db, 'x@y.co', 'owner');
      const r1 = await fetch(`${base}/download/practice-program?t=${t}`, { headers: UA });
      assert.equal(r1.status, 200);
      assert.equal(r1.headers.get('content-type'), 'application/pdf');
      assert.match(r1.headers.get('content-disposition'), /attachment/);
      assert.equal(await r1.text(), '%PDF-1.4 test');
      db.prepare("UPDATE practice_links SET downloaded_at = '2000-01-01T00:00:00.000Z' WHERE token = ?").run(t);
      const r2 = await fetch(`${base}/download/practice-program?t=${t}`, { headers: UA });
      assert.equal(r2.status, 410);
      assert.match(await r2.text(), /already used/);
      assert.equal((await fetch(`${base}/download/practice-program?t=bad`, { headers: UA })).status, 404);
      assert.equal(sent.length, 0);   // no email service set: nothing sent
    } finally { fs.writeFileSync(enc, real); }
  } finally { server.close(); }
});
