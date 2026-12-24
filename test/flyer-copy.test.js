import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { openDb, upsertSourceTournament, getTournament } from '../src/db.js';
import { getConfig } from '../src/config.js';
import { mapRecord } from '../src/mapping.js';

test('flyers are copied to our site once and served from /flyer/<id>', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fly-'));
  const db = openDb(path.join(dir, 't.db'));
  const cfg = getConfig({ ADMIN_TOKEN: 'x', PUBLIC_URL: 'https://example.test', PORT: '0' });
  let fetched = 0;
  const fetchFn = async url => {
    if (url === 'https://cdn.example.org/flyers/big-open.jpeg') { fetched++; return new Response(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } }); }
    return new Response('{}', { status: 200 });
  };
  upsertSourceTournament(db, 'feed', mapRecord({ id: 'rr-big-open', name: 'Big Open', date: '2099-01-13', venue: 'Job Billiards Club', city: 'Madison', state: 'TN',
    notes: 'Runs Jan 13–17.\n$12,000 guaranteed added\nSource: rackradar.com', flyer_url: 'https://cdn.example.org/flyers/big-open.jpeg' }).value, { runId: 1, verified: false });
  const id = db.prepare('SELECT id FROM tournaments LIMIT 1').get().id;
  const server = createApp(db, cfg, { fetchFn });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/flyer/${id}`);
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.match(r.headers.get('content-disposition'), /billiard-action-time-flyer/);
    assert.equal(getTournament(db, id).hasFlyer, true);   // saved in our database
    r = await fetch(`${base}/flyer/${id}`);
    assert.equal(r.status, 200); assert.equal(fetched, 1);   // second time comes from our copy
    const page = await (await fetch(`${base}/api/tournaments/${id}`)).json();
    assert.equal(page.hasFlyer, true);
    assert.equal((await fetch(`${base}/flyer/999999`)).status, 404);
  } finally { server.close(); }
});
