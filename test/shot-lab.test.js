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

test('Shot Lab and games redirect, the shot engine stays for Shot Line, and the admin Shot Line lock still returns 401', async () => {
  const { server, base } = await start();
  try {
    // Shot Lab and the /play/ games were taken down: their old addresses redirect to guides.
    for (const [from, to] of [['/shot-lab', '/guides/how-to-aim-in-pool'], ['/play/', '/trick-shots/'], ['/play/aim-trainer', '/guides/how-to-aim-in-pool'], ['/play/practice-log', '/guides/pool-practice-drills']]) {
      const r = await fetch(base + from, { redirect: 'manual' });
      assert.equal(r.status, 301, from); assert.equal(r.headers.get('location'), to, from);
    }
    const engine = await fetch(base + '/shot-engine.js');
    const source = await engine.text();
    assert.equal(engine.status, 200);
    assert.match(source, /export function simulateShot/);
    assert.match(source, /export function traceAim/);
    assert.match(source, /TABLE_PRESETS/);

    const locked = await fetch(base + '/admin/shotline/');
    assert.equal(locked.status, 401);

    const home = await fetch(base + '/');
    assert.equal((await home.text()).includes('/admin/shotline'), false);

    const sitemap = await fetch(base + '/sitemap.xml');
    const xml = await sitemap.text();
    assert.equal(xml.includes('/shot-lab') || xml.includes('/play/'), false);
    assert.equal(xml.includes('shotline'), false);
  } finally {
    server.close();
  }
});
