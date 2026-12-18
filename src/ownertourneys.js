// Tournaments the owner sends to Claude to add (they email them in; the public can't post).
// Each file in content/tournaments/*.json holds { "tournaments": [ ... ] } in the same shape as the
// posting form: name, date (YYYY-MM-DD), time ("19:00"), game, entry, added, race, format, notes,
// repeatWeeks (0-11 more weekly dates), director { name, phone }, venue { name, address, city, state, zip, phone }.
// Loaded at every server start (so on each deploy) as source 'owner', published and verified. Re-loading is
// safe: each date has a fixed id (file name, position, date), so edits update the listing instead of adding one.
// Dates already in the past are skipped (the listing stays as it was).
import fs from 'node:fs';
import path from 'node:path';
import { validateSubmission } from './app.js';
import { upsertSourceTournament, tx } from './db.js';

export function loadOwnerTournaments(db, dir) {
  const counts = { inserted: 0, updated: 0, unchanged: 0, removed: 0, skipped: 0 }, problems = [];
  if (!fs.existsSync(dir)) return { counts, problems };
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    let list;
    try { const j = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); list = Array.isArray(j) ? j : j.tournaments || []; }
    catch (e) { problems.push(`${file}: ${e.message}`); continue; }
    tx(db, () => list.forEach((rec, i) => {
      const v = validateSubmission(rec);
      if (v.error) { counts.skipped++; if (!/today or later/.test(v.error)) problems.push(`${file} #${i + 1}: ${v.error}`); return; }
      const repeat = Math.max(0, Math.min(11, Number.parseInt(rec.repeatWeeks, 10) || 0));
      for (let k = 0; k <= repeat; k++) {
        const date = new Date(Date.parse(v.value.date + 'T00:00:00Z') + k * 7 * 864e5).toISOString().slice(0, 10);
        counts[upsertSourceTournament(db, 'owner', { ...v.value, date, updatedAt: null, externalId: `${file.replace(/\.json$/, '')}:${i}:${date}` }, { runId: null, verified: true })]++;
      }
    }));
  }
  return { counts, problems };
}
