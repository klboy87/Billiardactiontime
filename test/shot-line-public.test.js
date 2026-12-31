import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getConfig } from '../src/config.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'shotline', 'dist-public');

function start(adminToken = 'test-admin-token-value') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotline-pub-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: adminToken, PUBLIC_URL: 'http://127.0.0.1:3000', PORT: '0' });
  const server = createApp(db, cfg);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

test('Shot Line is open to everyone at /shot-line/app/ with no admin session', async () => {
  assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'shotline/dist-public is missing; run npm run build in shotline/');
  const { server, base } = await start();
  try {
    const page = await fetch(base + '/shot-line/app/');
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /\/shot-line\/app\/assets\//);
    assert.equal(html.includes('/admin/shotline'), false);
    assert.equal(page.headers.get('set-cookie'), null);
    assert.equal(page.headers.get('permissions-policy'), 'camera=(self)');
    assert.match(page.headers.get('x-robots-tag'), /noindex/);

    const bare = await fetch(base + '/shot-line/app', { redirect: 'manual' });
    assert.equal(bare.status, 301);
    assert.equal(bare.headers.get('location'), '/shot-line/app/');

    for (const name of fs.readdirSync(path.join(dist, 'assets'))) {
      const res = await fetch(base + '/shot-line/app/assets/' + name);
      assert.equal(res.status, 200, name);
      assert.match(res.headers.get('cache-control'), /immutable/);
      await res.arrayBuffer();
    }
    for (const name of ['sw.js', 'manifest.webmanifest', 'favicon.svg', 'sample/table.json', 'icons/icon-512.png']) {
      const res = await fetch(base + '/shot-line/app/' + name);
      assert.equal(res.status, 200, name);
      const body = await res.text();
      assert.equal(body.includes('/admin/shotline'), false, name + ' must not point at the admin path');
      if (name === 'manifest.webmanifest') {
        const mf = JSON.parse(body);
        assert.equal(mf.start_url, '/shot-line/app/');
        assert.equal(mf.scope, '/shot-line/app/');
      }
    }
    assert.equal((await fetch(base + '/shot-line/app/nope.js')).status, 404);
    assert.equal((await fetch(base + '/shot-line/app/..%2f..%2fserver.js')).status, 404);

    // The admin copy is still locked.
    assert.equal((await fetch(base + '/admin/shotline/')).status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('footer links Shot Line right before About; invite page and sign-up stay; not announced', async () => {
  const { server, base } = await start();
  try {
    for (const p of ['/', '/about', '/trick-shots/']) {
      const html = await (await fetch(base + p)).text();
      assert.match(html, /<a href="\/shot-line\/app\/">Shot&nbsp;Line<\/a> · <a href="\/about">About<\/a>/, p);
      assert.equal(html.split('/shot-line/app/').length - 1, 1, p + ' should link the app only once');
    }
    const invite = await fetch(base + '/shot-line');
    assert.equal(invite.status, 200);
    const inviteHtml = await invite.text();
    assert.match(inviteHtml, /data-invite-form/);
    const sitemap = await (await fetch(base + '/sitemap.xml')).text();
    assert.equal(sitemap.includes('/shot-line/app'), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
