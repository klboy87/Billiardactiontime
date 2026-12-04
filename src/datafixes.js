// One-time data fixes applied at startup. Each fix is idempotent (safe to run on every boot).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data-fixes');
const CANCEL_NOTE = 'MATCH CANCELED — no game.';

// Cabal vs Harrelson (Fulton, MS) was canceled: swap in the "Match Canceled" flyer and flag it.
function cabalHarrelsonCanceled(db, log) {
  const file = path.join(DIR, 'cabal-harrelson-canceled.jpg');
  if (!fs.existsSync(file)) return;
  const flyer = 'data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64');
  const rows = db.prepare(`SELECT id, notes, flyer_data FROM money_matches
    WHERE lower(player1) LIKE '%cabal%' AND lower(player2) LIKE '%harrelson%' AND lower(city)='fulton'`).all();
  for (const r of rows) {
    if (r.flyer_data === flyer && /^match canceled/i.test(r.notes || '')) continue;
    const notes = /^match canceled/i.test(r.notes || '') ? r.notes : [CANCEL_NOTE, r.notes].filter(Boolean).join(' ').slice(0, 600);
    db.prepare(`UPDATE money_matches SET flyer_data=?, notes=?, updated_at=datetime('now') WHERE id=?`).run(flyer, notes, r.id);
    log(`data fix: money match ${r.id} marked canceled with new flyer`);
  }
}

// Addresses that hard-bounced (domain does not exist). Stored as SHA-256 of the lowercased
// address so the public repo never shows them. Add a hash here to drop another bounced subscriber.
const BOUNCED = new Set([
  '0757bdfcf7fc9505c999703154b82282738af43c566ec1abb57b2a461353f946' // bounced Dec 3, 2026: domain not found
]);
function removeBouncedSubscribers(db, log) {
  const hash = e => crypto.createHash('sha256').update(String(e).trim().toLowerCase()).digest('hex');
  for (const { id, email } of db.prepare('SELECT id, email FROM subscribers').all()) {
    if (!BOUNCED.has(hash(email))) continue;
    db.prepare('DELETE FROM subscribers WHERE id=?').run(id);
    log(`data fix: removed bounced subscriber ${id}`);
  }
}

export function applyDataFixes(db, log = console.log) {
  for (const fix of [cabalHarrelsonCanceled, removeBouncedSubscribers]) {
    try { fix(db, log); } catch (e) { log(`data fix ${fix.name} failed: ${e.message}`); }
  }
}
