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

test('fan vote: one vote per person, any matching key blocks a second vote', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { openDb } = await import('../src/db.js');
  const P = await import('../src/polls.js');
  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'poll-')), 't.db'));
  P.initPolls(db);
  const iphoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', iphoneFb = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) [FBAN/FBIOS]';
  const me = { cookie: 'cookieAAAAAAAAAAAAAAAA', token: 'tokenAAAAAAAAAAAAAAAAA', ip: '1.2.3.4', ua: iphoneSafari };
  assert.equal(P.pollState(db, 'efren-vs-filler', me).mine, null);
  const v1 = P.vote(db, 'efren-vs-filler', me, 'efren'); assert.equal(v1.mine, 'efren'); assert.equal(v1.already, false);
  // new network (cell data), same browser: cookie and token still match
  const v2 = P.vote(db, 'efren-vs-filler', { ...me, ip: '9.9.9.9' }, 'filler'); assert.equal(v2.already, true); assert.equal(v2.mine, 'efren');
  // another app's browser on the same Wi-Fi: new cookie and token, but same network + iPhone
  const v3 = P.vote(db, 'efren-vs-filler', { cookie: 'cookieBBBBBBBBBBBBBBBB', token: 'tokenBBBBBBBBBBBBBBBBB', ip: '1.2.3.4', ua: iphoneFb }, 'filler'); assert.equal(v3.already, true);
  assert.deepEqual(v3.counts, { efren: 1, filler: 0 });
  // someone else entirely counts
  const other = P.vote(db, 'efren-vs-filler', { cookie: 'cookieCCCCCCCCCCCCCCCC', token: 'tokenCCCCCCCCCCCCCCCCC', ip: '5.6.7.8', ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' }, 'filler');
  assert.equal(other.already, false); assert.deepEqual(other.counts, { efren: 1, filler: 1 });
  assert.equal(P.vote(db, 'efren-vs-filler', me, 'nobody'), null);
});
