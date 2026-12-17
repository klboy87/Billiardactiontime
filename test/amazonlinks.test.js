import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkAmazonWords } from '../src/amazonlinks.js';

test('links the first mention of each product with the tag, never inside links or headings', () => {
  const html = '<h2>Cue chalk basics</h2><p>See <a href="/x">cue chalk</a>. Good cue chalk matters, and cue chalk again.</p><p>A jump cue and a pool glove.</p>';
  const { html: out, added } = linkAmazonWords(html, 'test-20');
  assert.equal(added, 3);
  assert.match(out, /<h2>Cue chalk basics<\/h2>/);
  assert.match(out, /<a href="\/x">cue chalk<\/a>\. Good <a href="https:\/\/www\.amazon\.com\/s\?k=pool%20cue%20chalk&amp;tag=test-20" target="_blank" rel="sponsored nofollow noopener" class="amz-word">cue chalk<\/a> matters, and cue chalk again/);
  assert.match(out, /class="amz-word">jump cue<\/a>/);
  assert.match(out, /class="amz-word">pool glove<\/a>/);
});

test('at most 4 links, and nothing without a tag', () => {
  const html = '<p>cue chalk, jump cue, break cue, cue case, pool glove, rack template</p>';
  assert.equal(linkAmazonWords(html, 'test-20').added, 4);
  assert.deepEqual(linkAmazonWords(html, ''), { html, added: 0 });
});
