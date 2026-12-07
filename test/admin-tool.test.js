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
const dist = path.join(root, 'shotline', 'dist');

function start(adminToken, publicUrl = 'http://127.0.0.1:3000') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotline-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: adminToken, PUBLIC_URL: publicUrl, PORT: '0' });
  const server = createApp(db, cfg);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const bearer = token => ({ authorization: 'Bearer ' + token });

test('admin tool is closed without the admin session and open with it', async () => {
  assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'shotline/dist is missing; run npm run build in shotline/');
  const token = 'test-admin-token-value';
  const { server, base } = await start(token);
  try {
    const paths = [
      '/admin/shotline',
      '/admin/shotline/',
      '/admin/shotline/index.html',
      '/admin/shotline/sw.js',
      '/admin/shotline/manifest.webmanifest',
      '/admin/shotline/favicon.svg',
      '/admin/shotline/sample/table.jpg',
      '/admin/shotline/sample/table.json',
      '/admin/shotline/icons/icon-512.png',
      '/admin/shotline/does-not-exist.js',
    ];
    const assets = fs.readdirSync(path.join(dist, 'assets')).filter(name => !name.endsWith('.map'));
    assert.ok(assets.length > 0);
    for (const name of assets) paths.push('/admin/shotline/assets/' + name);

    const adminDenied = await fetch(base + '/api/admin/summary');
    const adminBody = await adminDenied.text();
    assert.equal(adminDenied.status, 401);
    for (const p of paths) {
      const anon = await fetch(base + p);
      const body = await anon.text();
      assert.equal(anon.status, 401, p);
      assert.equal(body, adminBody, p);
      assert.equal(body.includes('Shot Line'), false, p);
      assert.equal(anon.headers.get('content-type') || '', adminDenied.headers.get('content-type'));
      const wrong = await fetch(base + p, { headers: bearer('nope') });
      assert.equal(wrong.status, 401, p);
      const badCookie = await fetch(base + p, { headers: { cookie: 'bat_shotline=v1.9999999999.1.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } });
      assert.equal(badCookie.status, 401, p);
    }

    const page = await fetch(base + '/admin/shotline/', { headers: bearer(token) });
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(html, /<title>Shot Line/);
    assert.match(html, /noindex, nofollow/);
    assert.match(html, /\/admin\/shotline\/assets\//);
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.match(page.headers.get('cache-control'), /private, no-store/);
    assert.match(page.headers.get('permissions-policy'), /camera=\(self\)/);
    assert.doesNotMatch(page.headers.get('permissions-policy'), /camera=\(\)/);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /media-src 'self' blob: data:/);
    assert.match(csp, /font-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /camera/);
    const setCookie = page.headers.get('set-cookie') || '';
    assert.match(setCookie, /bat_shotline=v1\.\d+\.\d+\.[A-Za-z0-9_-]{43}/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Path=\/admin\/shotline/);
    assert.doesNotMatch(setCookie, /Secure/);
    assert.equal(setCookie.includes(token), false);

    const home = await fetch(base + '/');
    const homeHtml = await home.text();
    assert.equal(home.status, 200);
    assert.equal(homeHtml.includes('/admin/shotline'), false);
    assert.equal(home.headers.get('permissions-policy'), null);
    assert.match(home.headers.get('content-security-policy'), /fonts\.gstatic\.com/);
    assert.doesNotMatch(home.headers.get('content-security-policy'), /media-src/);

    for (const name of ['sw.js', 'manifest.webmanifest', 'favicon.svg', 'sample/table.jpg', 'sample/table.json', 'icons/icon-192.png', ...assets.map(n => 'assets/' + n)]) {
      const res = await fetch(base + '/admin/shotline/' + name, { headers: bearer(token) });
      assert.equal(res.status, 200, name);
      assert.match(res.headers.get('cache-control'), /private, no-store/, name);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', name);
      assert.match(res.headers.get('permissions-policy'), /camera=\(self\)/, name);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.ok(bytes.length > 0, name);
      if (name === 'sample/table.jpg') assert.equal(bytes[0], 0xff);
      if (name === 'manifest.webmanifest') {
        const manifest = JSON.parse(bytes.toString('utf8'));
        assert.equal(manifest.start_url, '/admin/shotline/');
        assert.equal(manifest.scope, '/admin/shotline/');
        for (const icon of manifest.icons) assert.ok(icon.src.startsWith('/admin/shotline/'));
      }
      if (name === 'sw.js') {
        const sw = bytes.toString('utf8');
        assert.match(sw, /\/admin\/shotline/);
        assert.match(sw, /status === 401/);
        assert.doesNotMatch(sw, /cache\.addAll\(\["\/"/);
      }
    }

    const sample = await fetch(base + '/admin/shotline/sample/table.json', { headers: bearer(token) });
    const sampleJson = await sample.json();
    assert.equal(sampleJson.image, 'table.jpg');

    const summary = await fetch(base + '/api/admin/summary', { headers: bearer(token) });
    assert.equal(summary.status, 200);
    const minted = summary.headers.get('set-cookie') || '';
    const cookie = minted.split(';')[0];
    assert.match(cookie, /^bat_shotline=/);
    const withCookie = await fetch(base + '/admin/shotline/sw.js', { headers: { cookie } });
    assert.equal(withCookie.status, 200);
    assert.match(await withCookie.text(), /shot-line-v1/);

    const loggedOut = await fetch(base + '/api/admin/logout', { method: 'POST', headers: { cookie } });
    assert.equal(loggedOut.status, 200);
    const cleared = loggedOut.headers.get('set-cookie') || '';
    assert.match(cleared, /bat_shotline=;/);
    assert.match(cleared, /Max-Age=0/);
    assert.match(cleared, /Path=\/admin\/shotline/);
    const after = await fetch(base + '/admin/shotline/', { headers: { cookie } });
    assert.equal(after.status, 401);
    assert.equal(await after.text(), adminBody);
    const stillToken = await fetch(base + '/admin/shotline/favicon.svg', { headers: bearer(token) });
    assert.equal(stillToken.status, 200);

    const sneak = await fetch(base + '/admin/shotline/%2e%2e/%2e%2e/package.json', { headers: bearer(token) });
    assert.notEqual(sneak.status, 200);
    const sneakBody = await sneak.text();
    assert.equal(sneakBody.includes('"billiard-action-time"'), false);

    const robots = await fetch(base + '/robots.txt');
    const robotsTxt = await robots.text();
    assert.equal(robots.status, 200);
    assert.equal(robotsTxt.toLowerCase().includes('shotline'), false);
    assert.equal(robotsTxt.includes('/admin'), false);
    const sitemap = await fetch(base + '/sitemap.xml');
    const xml = await sitemap.text();
    assert.equal(sitemap.status, 200);
    assert.equal(xml.includes('shotline'), false);
    const feed = await fetch(base + '/feed.xml');
    assert.equal((await feed.text()).includes('shotline'), false);

    const appJs = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
    assert.equal((appJs.match(/href="\/admin\/shotline\/"/g) || []).length, 1);
    assert.equal(fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8').includes('/admin/shotline'), false);
    assert.match(fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8'), /startsWith\('\/admin\/'\)/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('admin tool stays closed when the admin token is not set', async () => {
  const { server, base } = await start('');
  try {
    const api = await fetch(base + '/api/admin/summary');
    const page = await fetch(base + '/admin/shotline/');
    assert.equal(api.status, 403);
    assert.equal(page.status, 403);
    assert.equal(await page.text(), await api.text());
    assert.match(await (await fetch(base + '/api/admin/summary')).text(), /ADMIN_TOKEN/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('https admin session cookie is marked Secure', async () => {
  const token = 'test-admin-token-value';
  const { server, base } = await start(token, 'https://billiardactiontime.com');
  try {
    const res = await fetch(base + '/api/admin/summary', { headers: bearer(token) });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie') || '', /Secure/);
    const page = await fetch(base + '/');
    assert.equal((await page.text()).includes('/admin/shotline'), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
