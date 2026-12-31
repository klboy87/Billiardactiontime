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
