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
