import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { getConfig } from '../src/config.js';
import * as SS from '../src/sitesearch.js';

test('query words: common words dropped, "eight" = 8, plurals match', () => {
  assert.deepEqual(SS.terms('How to break in Eight-Ball tournaments'), ['break', '8', 'ball', 'tournament']);
  assert.deepEqual(SS.terms('the and of'), []);
});

test('pages are read from their HTML and ranked by title first; results list matching players', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-'));
  const db = openDb(path.join(dir, 't.db'));
  const page = (title, desc, body) => `<html><head><title>${title} | Billiard Action Time</title><meta name="description" content="${desc}"></head><body><main id="main"><h1>${title}</h1><p>${body}</p><section class="card seo-cta">Get alerts</section></main></body></html>`;
  const a = SS.pageFromHtml('/guides/how-to-break', page('How to Break in Pool', 'Break tips.', 'Hit the head ball full with a level cue.'));
  const b = SS.pageFromHtml('/guides/9-ball-rules', page('9-Ball Rules', 'Official rules.', 'On the break, a ball must be pocketed or four balls must hit a rail.'));
  assert.equal(SS.pageFromHtml('/x', '<title>X</title><meta name="robots" content="noindex,follow">'), null);
  assert.equal(a.text.includes('Get alerts'), false);
  SS.setPages([b, a]);
  const r = SS.search(db, 'break');
  const pages = r.groups.find(g => g.key === 'page').items.map(x => x.url);
  assert.equal(pages[0], '/guides/how-to-break');       // title match beats a body match
  assert.ok(pages.includes('/guides/9-ball-rules'));
  assert.equal(SS.search(db, 'break zzzzqqq').total, 0);  // every word has to match
  const html = SS.searchPage(db, getConfig({ PUBLIC_URL: 'http://127.0.0.1:3000' }), 'break');
  assert.match(html, /<b>Break<\/b>/);
  assert.match(html, /noindex/);
  assert.match(html, /href="\/guides\/how-to-break"/);
});

test('every page has the "Search the website" box, and /site-search answers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss2-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: 'ss-test', PUBLIC_URL: 'http://127.0.0.1:3000', PORT: '0' });
  const server = createApp(db, cfg);
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const p of ['/', '/guides/', '/trick-shots/', '/tournaments/']) {
      const html = await (await fetch(base + p)).text();
      assert.match(html, /<form class="site-search" action="\/site-search"/, p);
      assert.match(html, /placeholder="Search the website"/, p);
    }
    const r = await fetch(base + '/site-search?q=michigan');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /Pool tournaments in <b>Michigan<\/b>/);
    assert.match(html, /href="\/tournaments\/michigan"/);
  } finally { server.close(); }
});

test('weekly search insights: counts and no-result searches, emails and phone numbers left out', async () => {
  const D = await import('../src/db.js');
  const db = D.openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ss3-')), 't.db'));
  const day = D.todayIso();
  D.recordSiteSearches(db, [[day, 'one pocket', 3, 12], [day, 'bar box rules', 2, 0], [day, 'me@mail.com', 1, 0], [day, 'call 313-555-1234', 1, 0]]);
  const r = D.siteSearchInsights(db, 7);
  assert.equal(r.total, 7);
  assert.deepEqual(r.top.map(x => x.q), ['one pocket', 'bar box rules']);
  assert.deepEqual(r.noResults.map(x => x.q), ['bar box rules']);
});

test('graphing page: footer link next to Shot Line, search graphs without the admin login', async () => {
  const D = await import('../src/db.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss4-'));
  const db = D.openDb(path.join(dir, 't.db'));
  D.recordSiteSearches(db, [[D.todayIso(), 'one pocket', 3, 12], [D.todayIso(), 'bar box rules', 2, 0], [D.todayIso(), 'me@mail.com', 1, 0]]);
  const server = createApp(db, getConfig({ ADMIN_TOKEN: 'ss-test', PUBLIC_URL: 'http://127.0.0.1:3000', PORT: '0' }));
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const p of ['/', '/guides/']) assert.match(await (await fetch(base + p)).text(), /<a href="\/graphing">Graphing<\/a> · <a href="\/shot-line\/app\/">Shot&nbsp;Line<\/a>/, p);
    const r = await fetch(base + '/graphing');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /one pocket/); assert.match(html, /bar box rules/); assert.doesNotMatch(html, /me@mail\.com/);
    assert.match(html, /noindex/);
  } finally { server.close(); }
});

test('"east side" finds "Eastside" (and the other way round); notes and past tournaments are searched', async () => {
  const D = await import('../src/db.js');
  const db = D.openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ss5-')), 't.db'));
  const today = D.todayIso(), day = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const { mapRecord } = await import('../src/mapping.js');
  const rec = (id, name, venue, date, notes = '') => mapRecord({ id, name, date, venue, city: 'Detroit', state: 'MI', game: '9-Ball', notes });
  for (const r of [rec('a1', 'Friday 9-Ball', 'Eastside Billiards', day(3)), rec('a2', 'Sunday 8-Ball', 'Corner Pocket', day(5), 'Held at the East Side Moose Lodge hall'), rec('a3', 'Last Week 9-Ball', 'Eastside Billiards', day(-6))])
    D.upsertSourceTournament(db, 'feed', r.value, { runId: 1, verified: true });
  (await import('../src/seo.js')).invalidate(); SS.invalidate();
  const r = SS.search(db, 'east side');
  const up = (r.groups.find(g => g.key === 'tournament') || { items: [] }).items.map(x => x.title);
  assert.ok(up.includes('Friday 9-Ball'), 'Eastside venue'); assert.ok(up.includes('Sunday 8-Ball'), 'notes');
  assert.deepEqual((r.groups.find(g => g.key === 'past') || { items: [] }).items.map(x => x.title), ['Last Week 9-Ball']);
  assert.ok((SS.search(db, 'eastside').groups.find(g => g.key === 'tournament') || { items: [] }).items.some(x => x.title === 'Sunday 8-Ball'), '"eastside" finds "East Side" in the notes');
});
