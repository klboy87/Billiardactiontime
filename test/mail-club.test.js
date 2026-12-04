import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, addMailAddress, listMailAddresses, removeMailAddress, summary } from '../src/db.js';
import { cleanMailAddress, mailClubPage } from '../src/mailclub.js';

test('Monthly recap by mail: addresses are validated, saved once, listed and removable', () => {
  const good = { name: ' Jane  Doe ', street: '123 Main St', street2: 'Apt 4', city: 'Battle Creek', state: 'mi', zip: '49017', email: 'JANE@X.COM', subscribe: true };
  assert.match(cleanMailAddress({ ...good, name: '' }).error, /name/);
  assert.match(cleanMailAddress({ ...good, street: 'Main St' }).error, /street/);
  assert.match(cleanMailAddress({ ...good, city: '' }).error, /city/);
  assert.match(cleanMailAddress({ ...good, state: 'ZZ' }).error, /state/);
  assert.match(cleanMailAddress({ ...good, zip: '4901' }).error, /ZIP/);
  assert.match(cleanMailAddress({ ...good, email: 'nope' }).error, /email/);
  assert.equal(cleanMailAddress({ ...good, street: 'PO Box' }).error, undefined);
  const ok = cleanMailAddress(good).value;
  assert.deepEqual(ok, { name: 'Jane Doe', street: '123 Main St', street2: 'Apt 4', city: 'Battle Creek', state: 'MI', zip: '49017', email: 'jane@x.com', subscribe: true });
  assert.equal(cleanMailAddress({ ...good, zip: '490171234' }).value.zip, '49017-1234');
  assert.equal(cleanMailAddress({ ...good, email: '' }).value.subscribe, false);

  const db = openDb(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mail-')), 't.db'));
  addMailAddress(db, ok, 'bio');
  addMailAddress(db, { ...ok, street: '123 main st.', email: '' });   // same person and address: updated, not duplicated
  addMailAddress(db, { ...ok, name: 'Sam Roe', street: '9 Oak Ave', street2: '' });
  const list = listMailAddresses(db);
  assert.equal(list.length, 2);
  assert.equal(summary(db).mailAddresses, 2);
  const jane = list.find(a => a.name === 'Jane Doe');
  assert.equal(jane.email, 'jane@x.com');   // a repeat signup without email keeps the one on file
  assert.ok(removeMailAddress(db, jane.id));
  assert.equal(removeMailAddress(db, jane.id), false);
  assert.equal(listMailAddresses(db).length, 1);

  const html = mailClubPage({ publicUrl: 'https://billiardactiontime.com' });
  assert.match(html, /form data-mail/);
  assert.match(html, /<option value="MI">Michigan<\/option>/);
  assert.ok(!html.includes('9 Oak Ave'));   // addresses are never on the public page
});
