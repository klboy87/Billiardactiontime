import test from 'node:test';
import assert from 'node:assert/strict';
import { findTourneysUrl } from '../src/seo.js';
import { mapRecord } from '../src/mapping.js';
import { contentHash } from '../src/db.js';

const own = 'https://www.findtourneys.com/tournament.php?id=30097';
test('FindTourneys listings link to their own page there, or its home page', () => {
  assert.equal(findTourneysUrl({ notes: 'Source: findtourneys.com. Recurring weekly friday', sourceUrl: own }), own);
  assert.equal(findTourneysUrl({ notes: 'Source: findtourneys.com' }), 'https://www.findtourneys.com');
  assert.equal(findTourneysUrl({ notes: 'Source: findtourneys.com', sourceUrl: 'https://example.com/x' }), 'https://www.findtourneys.com');
  assert.equal(findTourneysUrl({ notes: 'Source: rackradar.com', sourceUrl: own }), null);
  assert.equal(findTourneysUrl({ notes: null }), null);
});

test('the feed field source_url is read, and changes the listing hash only when set', () => {
  const rec = { id: 'ft-x', name: '8 Ball', date: '2026-12-18', venue: 'The RAB', city: 'Conway', state: 'AR' };
  const plain = mapRecord(rec).value, linked = mapRecord({ ...rec, source_url: own }).value;
  assert.equal(linked.sourceUrl, own);
  assert.equal(linked.website, null);
  assert.notEqual(contentHash(plain, 1), contentHash(linked, 1));
});
