import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getConfig } from '../src/config.js';

function start() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotlab-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: 'shot-lab-test-token', PUBLIC_URL: 'http://127.0.0.1:3000', PORT: '0' });
  const server = createApp(db, cfg);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('Shot Lab is public and the admin Shot Line lock still returns 401', async () => {
  const { server, base } = await start();
  try {
    const page = await fetch(base + '/shot-lab');
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /Shot Lab/);
    assert.match(html, /\/shot-lab\.js/);
    assert.match(html, /\/shot-lab\.css/);
    // No page may show the owner's personal name (kept here only as a hash).
    const hash = w => crypto.createHash('sha256').update(w).digest('hex');
    assert.ok(!(html.toLowerCase().match(/[a-z]+/g) || []).some(w => hash(w) === 'd2a81e1a09f12d8771689004eb232ffc393f32c513e1791f17abba76ae7aebe8'));
    assert.match(html, /Billiard Action Time/);

    const engine = await fetch(base + '/shot-engine.js');
    const source = await engine.text();
    assert.equal(engine.status, 200);
    assert.match(source, /export function simulateShot/);
    assert.match(source, /export function traceAim/);
    assert.match(source, /TABLE_PRESETS/);

    const client = await fetch(base + '/shot-lab.js');
    assert.equal(client.status, 200);
    assert.match(await client.text(), /from "\/shot-engine\.js"/);

    const locked = await fetch(base + '/admin/shotline/');
    assert.equal(locked.status, 401);

    const home = await fetch(base + '/');
    assert.equal((await home.text()).includes('/admin/shotline'), false);

    const sitemap = await fetch(base + '/sitemap.xml');
    const xml = await sitemap.text();
    assert.match(xml, /\/shot-lab/);
    assert.equal(xml.includes('shotline'), false);
  } finally {
    server.close();
  }
});
