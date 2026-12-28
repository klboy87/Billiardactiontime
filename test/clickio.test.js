import test from 'node:test';
import assert from 'node:assert/strict';
import { getConfig } from '../src/config.js';
import { adsHead } from '../src/seo.js';

test('Clickio tag goes in the page head only when CLICKIO_TAG is set', () => {
  assert.equal(getConfig({}).clickioTag, '');
  assert.doesNotMatch(adsHead(getConfig({})), /clickio/);
  const cfg = getConfig({ CLICKIO_TAG: '//s.clickiocdn.com/t/123456/360_light.js' });
  assert.equal(cfg.clickioTag, 'https://s.clickiocdn.com/t/123456/360_light.js');
  assert.match(adsHead(cfg), /<script async type="text\/javascript" src="https:\/\/s\.clickiocdn\.com\/t\/123456\/360_light\.js"><\/script>/);
  assert.equal(getConfig({ CLICKIO_TAG: 'javascript:alert(1)' }).clickioTag, '');
});

test('fan vote: one vote per person, first vote stands', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { openDb } = await import('../src/db.js');
  const P = await import('../src/polls.js');
  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'poll-')), 't.db'));
  P.initPolls(db);
  const a = P.voterKey('1.2.3.4', 'Safari'), b = P.voterKey('5.6.7.8', 'Chrome');
  assert.equal(P.pollState(db, 'efren-vs-filler', a).mine, null);
  assert.equal(P.vote(db, 'efren-vs-filler', a, 'efren').mine, 'efren');
  const again = P.vote(db, 'efren-vs-filler', a, 'filler');   // a second try changes nothing
  assert.equal(again.mine, 'efren'); assert.deepEqual(again.counts, { efren: 1, filler: 0 });
  assert.deepEqual(P.vote(db, 'efren-vs-filler', b, 'filler').counts, { efren: 1, filler: 1 });
  assert.equal(P.vote(db, 'efren-vs-filler', b, 'nobody'), null);
});
