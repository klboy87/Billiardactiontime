import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { botName, isBot, classifySource } from '../src/traffic.js';
import { openDb, unknownBreakdown, recordBotHits } from '../src/db.js';

test('bots are named, and our own site checks are tagged', () => {
  assert.equal(botName('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), 'Google (search crawler)');
  assert.match(botName('Mozilla/5.0 GPTBot/1.2'), /OpenAI/);
  assert.match(botName('curl/8.5.0'), /Scripts/);
  const ours = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130 BATSiteCheck';
  assert.equal(isBot(ours), true);
  assert.equal(botName(ours), 'Our own site checks');
  assert.equal(classifySource({ ua: 'Mozilla/5.0 (iPhone) musical_ly_32.1 TikTok' }), 'TikTok');
});

test('Direct / Unknown is split into cloud bots, no-script bots and real people', () => {
  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trace-')), 't.db'));
  const day = '2026-12-30';
  const v = db.prepare('INSERT INTO visits (day, visitor, page, source) VALUES (?,?,?,?)');
  const g = db.prepare('INSERT INTO visit_geo (day, visitor, country, org, hosting) VALUES (?,?,?,?,?)');
  const pt = db.prepare('INSERT INTO page_time (day, visitor, page, ms, views, last_at) VALUES (?,?,?,0,1,0)');
  v.run(day, 'c1', 'home', 'Direct / Unknown'); g.run(day, 'c1', 'US', 'Amazon.com, Inc.', 1);
  v.run(day, 'n1', 'tournaments', 'Direct / Unknown'); g.run(day, 'n1', 'US', 'Comcast', 0);
  v.run(day, 'r1', 'home', 'Direct / Unknown'); g.run(day, 'r1', 'US', 'Verizon', 0); pt.run(day, 'r1', 'home');
  v.run(day, 'r1', 'news', 'Google');   // later page, first source still Direct
  v.run(day, 'gg', 'home', 'Google'); g.run(day, 'gg', 'US', 'Verizon', 0); pt.run(day, 'gg', 'home');
  recordBotHits(db, [[day, 'Our own site checks', 2], [day, 'Our own site checks', 3], [day, 'Google (search crawler)', 1]]);
  const u = unknownBreakdown(db, '2026-12-01');
  assert.equal(u.total, 3); assert.equal(u.cloud, 1); assert.equal(u.nojs, 1); assert.equal(u.real, 1);
  assert.equal(u.cloudOrgs[0].name, 'Amazon.com, Inc.');
  assert.equal(u.nojsPages[0].name, 'tournaments');
  assert.equal(u.realPages[0].name, 'home');
  assert.deepEqual(u.bots[0], { bot: 'Our own site checks', hits: 5 });
});

test('every view counts; bots are counted apart from real people', async () => {
  const D = await import('../src/db.js');
  const db = D.openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'views-')), 't.db'));
  const day = D.todayIso();
  D.recordVisitsBulk(db, [[day, 'p1', 'home', 'Direct / Unknown', 2], [day, 'b1', 'home', 'Direct / Unknown', 9], [day, 'b2', 'tournaments', 'Google', 4]]);
  D.recordVisitsBulk(db, [[day, 'p1', 'home', 'Google', 1], [day, 'p1', 'news', 'Google', 1]]);   // repeat views add up; first source stays
  const g = db.prepare('INSERT INTO visit_geo (day, visitor, country, org, hosting) VALUES (?,?,?,?,?)');
  g.run(day, 'p1', 'US', 'Verizon', 0); g.run(day, 'b1', 'US', 'Amazon', 1); g.run(day, 'b2', 'US', 'Comcast', 0);
  db.prepare('INSERT INTO page_time (day, visitor, page, ms, views, last_at) VALUES (?,?,?,0,1,0)').run(day, 'p1', 'home');
  D.recordBotHits(db, [[day, 'Our own site checks', 6]]);
  const t = D.visitBreakdown(db);
  assert.deepEqual(t.people, { visitors: 1, views: 4 });
  assert.deepEqual(t.bots.cloud, { visitors: 1, views: 9 });
  assert.deepEqual(t.bots.nojs, { visitors: 1, views: 4 });
  assert.equal(t.bots.ours, 6);
  assert.deepEqual(t.sources, [{ source: 'Direct / Unknown', visitors: 1, views: 4 }]);
  assert.equal(t.visitors, 1);
  assert.deepEqual(t.pages.find(p => p.page === 'home'), { page: 'home', views: 3, people: 1 });
});

test('results page counts real people and views, not bots', async () => {
  const D = await import('../src/db.js');
  const db = D.openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'res-')), 't.db'));
  const day = D.todayIso();
  D.recordVisitsBulk(db, [[day, 'p1', 'tournament-results', 'Google', 3], [day, 'b1', 'tournament-results', 'Direct / Unknown', 7]]);
  db.prepare('INSERT INTO visit_geo (day, visitor, country, org, hosting) VALUES (?,?,?,?,?)').run(day, 'b1', 'US', 'Amazon', 1);
  db.prepare('INSERT INTO visit_geo (day, visitor, country, org, hosting) VALUES (?,?,?,?,?)').run(day, 'p1', 'US', 'Verizon', 0);
  db.prepare('INSERT INTO page_time (day, visitor, page, ms, views, last_at) VALUES (?,?,?,0,1,0)').run(day, 'p1', 'tournament-results');
  D.recordSponsorClick(db, { day, visitor: 'p1', sponsor: 'email-results', page: '/r/all' });
  const r = D.resultsPageStats(db);
  assert.deepEqual(r.today, { people: 1, views: 3, emailPeople: 1, emailClicks: 1 });
});

test('results page: states picked and where visitors are', async () => {
  const D = await import('../src/db.js');
  const db = D.openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rst-')), 't.db'));
  const day = D.todayIso();
  D.recordResultsStates(db, [[day, 'p1', 'MI', 1], [day, 'p1', 'MI', 2], [day, 'p2', 'MI', 1], [day, 'p2', 'OH', 1], [day, 'b1', 'TX', 5]]);
  const g = db.prepare('INSERT INTO visit_geo (day, visitor, country, region, org, hosting) VALUES (?,?,?,?,?,?)');
  g.run(day, 'p1', 'US', 'Michigan', 'Comcast', 0); g.run(day, 'p2', 'US', 'Ohio', 'Spectrum', 0); g.run(day, 'b1', 'US', 'Virginia', 'Amazon', 1);
  D.recordVisitsBulk(db, [[day, 'p1', 'tournament-results', 'Google', 1], [day, 'p2', 'tournament-results', 'Direct / Unknown', 1], [day, 'b1', 'tournament-results', 'Direct / Unknown', 1]]);
  const pt = db.prepare('INSERT INTO page_time (day, visitor, page, ms, views, last_at) VALUES (?,?,?,0,1,0)'); pt.run(day, 'p1', 'tournament-results'); pt.run(day, 'p2', 'tournament-results');
  const r = D.resultsPageStats(db);
  assert.deepEqual(r.picks.map(x => [x.state, x.month, x.views]), [['MI', 2, 4], ['OH', 1, 1]]);
  assert.deepEqual(r.homes.map(x => [x.home, x.month]).sort(), [['Michigan', 1], ['Ohio', 1]]);
});
