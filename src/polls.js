// Fan votes ("who's better?") on the home page. One vote per person. Without logins nothing is perfect, so a vote
// is tied to several keys and a match on ANY of them means "already voted" (the first vote stands):
//   c:  a long-lived cookie the server gives each browser
//   t:  an id the page keeps in the browser's storage
//   iu: network address + full browser id (hashed)
//   io: network address + kind of device (iPhone, Android, Windows...), for 24 hours, which catches the same person
//       switching browsers or apps on the same Wi-Fi. Addresses are only ever stored hashed.
import crypto from 'node:crypto';

export const POLLS = {
  'efren-vs-filler': { question: 'Prime Efren vs Joshua Filler: race to 100, both in their prime. Who wins?', choices: ['efren', 'filler'] }
};

export function initPolls(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS poll_votes (
    poll TEXT NOT NULL, voter TEXT NOT NULL, choice TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (poll, voter));
  CREATE TABLE IF NOT EXISTS poll_keys (
    poll TEXT NOT NULL, k TEXT NOT NULL, choice TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (poll, k));`);
  // votes from before keys existed: link each one's network+browser key
  db.exec("INSERT OR IGNORE INTO poll_keys (poll, k, choice, created_at) SELECT poll, 'iu:' || voter, choice, created_at FROM poll_votes");
}

const h = s => crypto.createHash('sha256').update('bat-poll|' + s).digest('hex').slice(0, 32);
const osOf = ua => { const u = String(ua || ''); return /iPhone|iPad|iPod/.test(u) ? 'ios' : /Android/.test(u) ? 'android' : /Windows/.test(u) ? 'win' : /Mac OS X|Macintosh/.test(u) ? 'mac' : /CrOS/.test(u) ? 'cros' : /Linux/.test(u) ? 'linux' : 'other'; };
const okId = v => /^[A-Za-z0-9_-]{16,64}$/.test(String(v || '')) ? String(v) : '';
export const voterKey = (ip, ua) => h(`${ip || ''}|${ua || ''}`);
export const newId = () => crypto.randomBytes(18).toString('base64url');

// The keys for one visitor: { cookie, token, ip, ua }.
export function keysFor({ cookie, token, ip, ua }) {
  const ks = [];
  if (okId(cookie)) ks.push('c:' + h(cookie));
  if (okId(token)) ks.push('t:' + h(token));
  ks.push('iu:' + voterKey(ip, ua));
  ks.push('io:' + h(`${ip || ''}|${osOf(ua)}`));
  return ks;
}

function priorChoice(db, poll, ks) {
  for (const k of ks) {
    const r = db.prepare(`SELECT choice FROM poll_keys WHERE poll = ? AND k = ? AND (k NOT LIKE 'io:%' OR created_at >= datetime('now', '-1 day'))`).get(poll, k);
    if (r) return r.choice;
  }
  return null;
}

export function pollState(db, poll, who) {
  const p = POLLS[poll]; if (!p) return null;
  const rows = db.prepare('SELECT choice, COUNT(*) n FROM poll_votes WHERE poll = ? GROUP BY choice').all(poll);
  const counts = Object.fromEntries(p.choices.map(c => [c, 0]));
  for (const r of rows) if (r.choice in counts) counts[r.choice] = Number(r.n);
  const mine = who ? priorChoice(db, poll, keysFor(who)) : null;
  return { poll, counts, total: Object.values(counts).reduce((a, b) => a + b, 0), mine };
}

// Records the vote unless this visitor already voted under any key (then their first vote stands, and any new keys
// get linked to it so the next visit from them is recognized too). Returns the poll state.
export function vote(db, poll, who, choice) {
  const p = POLLS[poll]; if (!p || !p.choices.includes(choice)) return null;
  const ks = keysFor(who), prior = priorChoice(db, poll, ks), final = prior || choice;
  if (!prior) db.prepare('INSERT OR IGNORE INTO poll_votes (poll, voter, choice) VALUES (?,?,?)').run(poll, ks.find(k => k.startsWith('iu:')), choice);
  const ins = db.prepare("INSERT INTO poll_keys (poll, k, choice) VALUES (?,?,?) ON CONFLICT(poll, k) DO UPDATE SET created_at = CASE WHEN poll_keys.k LIKE 'io:%' THEN datetime('now') ELSE poll_keys.created_at END");
  for (const k of ks) ins.run(poll, k, final);
  return { ...pollState(db, poll, who), already: !!prior };
}
