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
const dist = path.join(root, 'billiards', 'dist');

function start(adminToken, publicUrl = 'http://127.0.0.1:3000') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'billiards-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: adminToken, PUBLIC_URL: publicUrl, PORT: '0' });
  const server = createApp(db, cfg);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const bearer = token => ({ authorization: 'Bearer ' + token });
const cookiePair = header => {
  const raw = header || '';
  const part = raw.split(/,(?=\s*bat_)/).find(c => c.trim().startsWith('bat_billiards='));
  assert.ok(part, raw);
  return part.split(';')[0].trim();
};

test('3D billiards stays behind the admin session', async () => {
  assert.ok(fs.existsSync(path.join(dist, 'index.html')), 'billiards/dist is missing');
  const token = 'test-admin-token-value';
  const { server, base } = await start(token);
  try {
    const assets = fs.readdirSync(path.join(dist, 'assets'));
    assert.ok(assets.length > 0);
    const paths = ['/admin/billiards', '/admin/billiards/', '/admin/billiards/index.html', '/admin/billiards/does-not-exist.js'];
    for (const name of assets) paths.push('/admin/billiards/assets/' + name);

    const adminDenied = await fetch(base + '/api/admin/summary');
    const adminBody = await adminDenied.text();
    assert.equal(adminDenied.status, 401);
    for (const p of paths) {
      const anon = await fetch(base + p, { redirect: 'manual' });
      assert.equal(anon.status, 401, p);
      assert.equal(await anon.text(), adminBody, p);
      assert.equal((anon.headers.get('content-type') || ''), adminDenied.headers.get('content-type'));
      const wrong = await fetch(base + p, { headers: bearer('nope'), redirect: 'manual' });
      assert.equal(wrong.status, 401, p);
      const badCookie = await fetch(base + p, { headers: { cookie: 'bat_billiards=v1.9999999999.1.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, redirect: 'manual' });
      assert.equal(badCookie.status, 401, p);
    }

    const page = await fetch(base + '/admin/billiards/', { headers: bearer(token) });
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(html, /<canvas id="view"/);
    assert.match(html, /Play a realistic 3D game of 8-ball/);
    assert.match(html, /\.\/assets\/index-/);
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(page.headers.get('cache-control'), /private, no-store/);
    const csp = page.headers.get('content-security-policy');
    assert.match(csp, /frame-ancestors 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /fonts\.googleapis\.com/);
    assert.match(csp, /fonts\.gstatic\.com/);
    assert.doesNotMatch(csp, /unsafe-eval/);
    const setCookie = page.headers.get('set-cookie') || '';
    assert.match(setCookie, /bat_billiards=v1\.\d+\.\d+\.[A-Za-z0-9_-]{43}/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Path=\/admin\/billiards/);
    assert.doesNotMatch(setCookie, /Secure/);
    assert.equal(setCookie.includes(token), false);
    assert.equal(setCookie.includes('bat_shotline'), false);

    const bare = await fetch(base + '/admin/billiards', { headers: bearer(token), redirect: 'manual' });
    assert.equal(bare.status, 302);
    assert.equal(bare.headers.get('location'), '/admin/billiards/');

    for (const name of assets) {
      const res = await fetch(base + '/admin/billiards/assets/' + name, { headers: bearer(token) });
      assert.equal(res.status, 200, name);
      assert.match(res.headers.get('cache-control'), /private, no-store/, name);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', name);
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.ok(bytes.length > 1000, name);
      if (name.endsWith('.js')) assert.match(res.headers.get('content-type'), /javascript/);
      if (name.endsWith('.css')) assert.match(res.headers.get('content-type'), /text\/css/);
    }

    const builtCss = fs.readFileSync(path.join(dist, 'assets', assets.find(n => n.endsWith('.css'))), 'utf8');
    assert.match(builtCss, /\[hidden\]\{display:none!important\}/);
    assert.match(fs.readFileSync(path.join(root, 'billiards', 'src', 'style.css'), 'utf8'), /\[hidden\] \{ display: none !important; \}/);

    const linked = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]);
    assert.ok(linked.length >= 2);
    for (const rel of linked) {
      const res = await fetch(base + '/admin/billiards/' + rel.slice(2), { headers: bearer(token) });
      assert.equal(res.status, 200, rel);
    }

    const summary = await fetch(base + '/api/admin/summary', { headers: bearer(token) });
    assert.equal(summary.status, 200);
    const billiardsCookie = cookiePair(summary.headers.get('set-cookie'));
    const shotlineCookie = (summary.headers.get('set-cookie') || '').split(';')[0];
    assert.match(shotlineCookie, /^bat_shotline=/);
    const withCookie = await fetch(base + '/admin/billiards/', { headers: { cookie: billiardsCookie } });
    assert.equal(withCookie.status, 200);
    assert.match(await withCookie.text(), /<canvas id="view"/);
    const shotlineOnly = await fetch(base + '/admin/billiards/', { headers: { cookie: shotlineCookie } });
    assert.equal(shotlineOnly.status, 401);
    const billiardsOnShotline = await fetch(base + '/admin/shotline/', { headers: { cookie: billiardsCookie } });
    assert.equal(billiardsOnShotline.status, 401);

    const loggedOut = await fetch(base + '/api/admin/logout', { method: 'POST', headers: { cookie: billiardsCookie } });
    assert.equal(loggedOut.status, 200);
    const cleared = loggedOut.headers.get('set-cookie') || '';
    assert.match(cleared, /bat_billiards=;/);
    assert.match(cleared, /Max-Age=0/);
    assert.match(cleared, /Path=\/admin\/billiards/);
    assert.match(cleared, /bat_shotline=;/);
    const after = await fetch(base + '/admin/billiards/', { headers: { cookie: billiardsCookie } });
    assert.equal(after.status, 401);

    const sneak = await fetch(base + '/admin/billiards/%2e%2e/%2e%2e/package.json', { headers: bearer(token) });
    assert.notEqual(sneak.status, 200);
    assert.equal((await sneak.text()).includes('"billiard-action-time"'), false);
    const post = await fetch(base + '/admin/billiards/', { method: 'POST', headers: bearer(token) });
    assert.equal(post.status, 404);

    const home = await fetch(base + '/');
    const homeHtml = await home.text();
    assert.equal(home.status, 200);
    assert.equal(homeHtml.includes('/admin/billiards'), false);
    assert.match(home.headers.get('content-security-policy'), /frame-src 'self'/);
    const version = await fetch(base + '/version.json');
    assert.equal(version.status, 200);
    assert.equal((await version.json()).commit !== undefined, true);

    const robots = await fetch(base + '/robots.txt');
    const robotsTxt = await robots.text();
    assert.equal(robotsTxt.includes('/admin/billiards'), false);
    assert.equal(robotsTxt.includes('/admin'), false);
    const sitemap = await fetch(base + '/sitemap.xml');
    assert.equal((await sitemap.text()).includes('/admin/billiards'), false);
    const feed = await fetch(base + '/feed.xml');
    assert.equal((await feed.text()).includes('/admin/billiards'), false);

    const appJs = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
    assert.equal((appJs.match(/href="\/admin\/billiards\/"/g) || []).length, 1);
    assert.match(appJs, /Play Fullscreen \(Phone Friendly\)/);
    assert.equal(indexHtml.includes('/admin/billiards'), false);
    assert.equal(indexHtml.toLowerCase().includes('3d billiards'), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('3D billiards stays closed when the admin token is not set', async () => {
  const { server, base } = await start('');
  try {
    const api = await fetch(base + '/api/admin/summary');
    const page = await fetch(base + '/admin/billiards/');
    assert.equal(api.status, 403);
    assert.equal(page.status, 403);
    assert.equal(await page.text(), await api.text());
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('https billiards session cookie is marked Secure', async () => {
  const token = 'test-admin-token-value';
  const { server, base } = await start(token, 'https://billiardactiontime.com');
  try {
    const res = await fetch(base + '/admin/billiards/', { headers: bearer(token) });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('set-cookie') || '', /Secure/);
    assert.match(res.headers.get('set-cookie') || '', /Path=\/admin\/billiards/);
    const home = await fetch(base + '/');
    assert.equal((await home.text()).includes('/admin/billiards'), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
