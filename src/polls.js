// Fan votes ("who's better?") on the home page. One vote per person: a person is their network address plus
// browser (hashed, never stored as-is), and the page also remembers the vote on the device.
import crypto from 'node:crypto';

export const POLLS = {
  'efren-vs-filler': { question: 'Prime Efren vs Joshua Filler: race to 100, both in their prime. Who wins?', choices: ['efren', 'filler'] }
};

export function initPolls(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS poll_votes (
    poll TEXT NOT NULL, voter TEXT NOT NULL, choice TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (poll, voter))`);
}

export const voterKey = (ip, ua) => crypto.createHash('sha256').update(`bat-poll|${ip || ''}|${ua || ''}`).digest('hex').slice(0, 32);

export function pollState(db, poll, voter) {
  const p = POLLS[poll]; if (!p) return null;
  const rows = db.prepare('SELECT choice, COUNT(*) n FROM poll_votes WHERE poll = ? GROUP BY choice').all(poll);
  const counts = Object.fromEntries(p.choices.map(c => [c, 0]));
  for (const r of rows) if (r.choice in counts) counts[r.choice] = Number(r.n);
  const mine = voter ? db.prepare('SELECT choice FROM poll_votes WHERE poll = ? AND voter = ?').get(poll, voter)?.choice || null : null;
  return { poll, counts, total: Object.values(counts).reduce((a, b) => a + b, 0), mine };
}

// Records the vote unless this person already voted (their first vote stands). Returns the poll state.
export function vote(db, poll, voter, choice) {
  const p = POLLS[poll]; if (!p || !p.choices.includes(choice)) return null;
  db.prepare('INSERT OR IGNORE INTO poll_votes (poll, voter, choice) VALUES (?,?,?)').run(poll, voter, choice);
  return pollState(db, poll, voter);
}
