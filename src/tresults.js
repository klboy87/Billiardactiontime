// Tournament Results: anyone can send in the results of a tournament (venue, winners, payouts,
// optional photo). Nothing is public until the admin approves it on the dashboard. The submitter's
// name and email are kept private (only for questions about the result).
import { GAMES, normalizeState, parseDate, clean } from './normalize.js';
import { listImported, rid } from './dpresults.js';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS tournament_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  state TEXT NOT NULL, venue TEXT NOT NULL, city TEXT NOT NULL, name TEXT NOT NULL,
  date TEXT NOT NULL, game TEXT NOT NULL, players INTEGER,
  first_name TEXT NOT NULL, first_pay TEXT, second_name TEXT, second_pay TEXT, third_name TEXT, third_pay TEXT,
  photo_data TEXT,
  submitter_name TEXT NOT NULL, submitter_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',        -- pending | approved | hidden
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tresults_status_date ON tournament_results(status, date);
`;

const MAX_PHOTO = 2_500_000; // characters of data URL (~1.8 MB image); the form shrinks photos well below this
const today = () => new Date().toISOString().slice(0, 10);
const daysFrom = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const text = (v, max) => clean(v).slice(0, max);
const pay = v => text(v, 30);

// Returns { error } or { value }.
export function validateResult(b) {
  if (!b || typeof b !== 'object') return { error: 'Missing form data' };
  const state = normalizeState(b.state);
  if (!state) return { error: 'Pick the state' };
  const venue = text(b.venue, 120); if (!venue) return { error: 'Enter the name of the venue' };
  const city = text(b.city, 80); if (!city) return { error: 'Enter the city' };
  const name = text(b.name, 150); if (!name) return { error: 'Enter the tournament name' };
  const date = parseDate(b.date);
  if (!date) return { error: 'Enter the date it was played' };
  if (date > daysFrom(today(), 1)) return { error: "The date can't be in the future" };
  if (date < daysFrom(today(), -400)) return { error: 'That date is more than a year ago' };
  const game = GAMES.includes(b.game) ? b.game : null; if (!game) return { error: 'Pick the game' };
  let players = null;
  if (b.players !== undefined && String(b.players).trim() !== '') {
    players = Number(b.players);
    if (!Number.isInteger(players) || players < 2 || players > 5000) return { error: 'Number of players should be a whole number' };
  }
  const firstName = text(b.firstName, 300); if (!firstName) return { error: "Enter the 1st place winner's name" };
  const submitterName = text(b.submitterName, 80); if (!submitterName) return { error: 'Enter your name' };
  const submitterEmail = text(b.submitterEmail, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitterEmail)) return { error: 'Enter a valid email address' };
  let photo = null;
  if (b.photo) {
    photo = String(b.photo);
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)) return { error: "That photo couldn't be read. Try a JPG or PNG." };
    if (photo.length > MAX_PHOTO) return { error: 'That photo is too large' };
  }
  return { value: {
    state, venue, city, name, date, game, players,
    firstName, firstPay: pay(b.firstPay), secondName: text(b.secondName, 300), secondPay: pay(b.secondPay),
    thirdName: text(b.thirdName, 300), thirdPay: pay(b.thirdPay), photo, submitterName, submitterEmail
  } };
}

export function createResult(db, v) {
  const r = db.prepare(`INSERT INTO tournament_results (state,venue,city,name,date,game,players,first_name,first_pay,second_name,second_pay,third_name,third_pay,photo_data,submitter_name,submitter_email)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(v.state, v.venue, v.city, v.name, v.date, v.game, v.players,
    v.firstName, v.firstPay || null, v.secondName || null, v.secondPay || null, v.thirdName || null, v.thirdPay || null,
    v.photo, v.submitterName, v.submitterEmail);
  return Number(r.lastInsertRowid);
}

const COLS = `id,state,venue,city,name,date,game,players,first_name,first_pay,second_name,second_pay,third_name,third_pay,
  (photo_data IS NOT NULL) has_photo,status,created_at,updated_at`;
const publicRow = r => ({
  id: r.id, state: r.state, venue: r.venue, city: r.city, name: r.name, date: r.date, game: r.game, players: r.players,
  places: [[r.first_name, r.first_pay], [r.second_name, r.second_pay], [r.third_name, r.third_pay]]
    .filter(([n]) => n).map(([n, p], i) => ({ place: i + 1, name: n, payout: p || null })),
  hasPhoto: !!r.has_photo
});

// Approved results, newest first; optionally one state.
export function listPublic(db, { state, limit = 200 } = {}) {
  const st = normalizeState(state);
  const rows = st
    ? db.prepare(`SELECT ${COLS} FROM tournament_results WHERE status='approved' AND state=? ORDER BY date DESC, id DESC LIMIT ?`).all(st, limit)
    : db.prepare(`SELECT ${COLS} FROM tournament_results WHERE status='approved' ORDER BY date DESC, id DESC LIMIT ?`).all(limit);
  const states = db.prepare(`SELECT state, COUNT(*) n FROM tournament_results WHERE status='approved' GROUP BY state ORDER BY state`).all()
    .map(r => ({ state: r.state, count: Number(r.n) }));
  return { results: rows.map(publicRow), states };
}

// Photo for an approved result (admins can see pending ones too).
export function getPhoto(db, id, { admin = false } = {}) {
  const r = db.prepare(`SELECT photo_data, status FROM tournament_results WHERE id=?`).get(id);
  if (!r || !r.photo_data || (!admin && r.status !== 'approved')) return null;
  return r.photo_data;
}

export function adminList(db) {
  const all = db.prepare(`SELECT ${COLS}, submitter_name, submitter_email FROM tournament_results ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 500`).all()
    .map(r => ({ ...publicRow(r), status: r.status, createdAt: r.created_at, submitterName: r.submitter_name, submitterEmail: r.submitter_email }));
  return { pending: all.filter(r => r.status === 'pending'), approved: all.filter(r => r.status === 'approved'), hidden: all.filter(r => r.status === 'hidden') };
}

// approve | hide | delete. Returns false if there is no such result.
export function adminAction(db, id, action) {
  if (action === 'delete') return db.prepare(`DELETE FROM tournament_results WHERE id=?`).run(id).changes > 0;
  const status = { approve: 'approved', hide: 'hidden' }[action];
  if (!status) return false;
  return db.prepare(`UPDATE tournament_results SET status=?, updated_at=datetime('now') WHERE id=?`).run(status, id).changes > 0;
}

export const pendingCount = db => Number(db.prepare(`SELECT COUNT(*) n FROM tournament_results WHERE status='pending'`).get().n);

// The Results tab: one month at a time (newest first), every approved result people sent in plus the results
// imported from tournament software (src/dpresults.js), optionally one state. Also the months and states to pick from.
export function listMonth(db, { month, state, offset = 0, limit = 60 } = {}) {
  const st = normalizeState(state) || '';
  const months = new Map();
  const addMonths = rows => { for (const r of rows) months.set(r.m, (months.get(r.m) || 0) + Number(r.n)); };
  addMonths(db.prepare(`SELECT substr(date,1,7) m, COUNT(*) n FROM tournament_results WHERE status='approved'${st ? ' AND state=?' : ''} GROUP BY m`).all(...(st ? [st] : [])));
  addMonths(db.prepare(`SELECT substr(date,1,7) m, COUNT(*) n FROM imported_results WHERE hidden=0${st ? ' AND state=?' : ''} GROUP BY m`).all(...(st ? [st] : [])));
  const monthList = [...months].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 36).map(([m, n]) => ({ month: m, count: n }));
  const mon = /^\d{4}-\d{2}$/.test(month || '') ? month : (monthList[0]?.month || new Date().toISOString().slice(0, 7));
  const states = new Map();
  for (const r of db.prepare(`SELECT state, COUNT(*) n FROM tournament_results WHERE status='approved' AND substr(date,1,7)=? GROUP BY state`).all(mon)) states.set(r.state, Number(r.n));
  for (const r of db.prepare(`SELECT state, COUNT(*) n FROM imported_results WHERE hidden=0 AND substr(date,1,7)=? GROUP BY state`).all(mon)) states.set(r.state, (states.get(r.state) || 0) + Number(r.n));
  const own = (st
    ? db.prepare(`SELECT ${COLS} FROM tournament_results WHERE status='approved' AND substr(date,1,7)=? AND state=?`).all(mon, st)
    : db.prepare(`SELECT ${COLS} FROM tournament_results WHERE status='approved' AND substr(date,1,7)=?`).all(mon)).map(r => ({ ...publicRow(r), source: 'site' }));
  const all = own.concat(listImported(db, { month: mon, state: st }))
    .sort((a, b) => b.date.localeCompare(a.date) || (a.source === 'site' ? -1 : 0) - (b.source === 'site' ? -1 : 0) || a.state.localeCompare(b.state) || a.name.localeCompare(b.name));
  const off = Math.max(0, Number(offset) || 0), lim = Math.min(200, Math.max(1, Number(limit) || 60));
  return { month: mon, state: st, months: monthList, states: [...states].sort((a, b) => a[0].localeCompare(b[0])).map(([state, count]) => ({ state, count })),
    total: all.length, offset: off, results: all.slice(off, off + lim) };
}

// The few newest results for a state (state pages and tournament pages).
export function listRecent(db, { state, limit = 3 } = {}) {
  const own = listPublic(db, { state, limit }).results;
  const st = normalizeState(state);
  return own.concat(listImported(db, { state: st || undefined, limit })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

// This week's results at a glance (home page box and the daily email): how many results in the last 7 days,
// from how many states, and the biggest fields. With a state, also that state's count and biggest results.
export function weekSummary(db, { state } = {}) {
  const st = normalizeState(state) || '';
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const own = db.prepare(`SELECT ${COLS} FROM tournament_results WHERE status='approved' AND date>=? AND date<=?`).all(from, today).map(r => ({ ...publicRow(r), source: 'site' }));
  const imp = db.prepare(`SELECT * FROM imported_results WHERE hidden=0 AND date>=? AND date<=?`).all(from, today)
    .map(r => ({ id: rid(r), source: r.source, name: r.name, venue: r.venue, city: r.city, state: r.state, date: r.date, game: r.game, players: r.players, places: JSON.parse(r.places || '[]') }));
  const all = own.concat(imp);
  const big = rows => rows.slice().sort((a, b) => (b.players || 0) - (a.players || 0) || b.date.localeCompare(a.date)).slice(0, 3)
    .map(r => ({ name: r.name, venue: r.venue, city: r.city, state: r.state, date: r.date, game: r.game, players: r.players, winner: r.places.filter(p => p.place === 1).map(p => p.name).join(' & ') }));
  const mine = st ? all.filter(r => r.state === st) : [];
  return { from, to: today, count: all.length, states: new Set(all.map(r => r.state)).size, top: big(all),
    state: st || null, stateCount: mine.length, stateTop: big(mine) };
}

// Every result played between two dates with at least `min` players, biggest fields first within each day
// (the daily email lists these; the Results tab shows the same results).
export function listRange(db, { from, to, min = 20, fillStates = false } = {}) {
  const own = db.prepare(`SELECT ${COLS} FROM tournament_results WHERE status='approved' AND date>=? AND date<=?`).all(from, to).map(r => ({ ...publicRow(r), source: 'site' }));
  const imp = db.prepare(`SELECT * FROM imported_results WHERE hidden=0 AND date>=? AND date<=?`).all(from, to)
    .map(r => ({ id: rid(r), source: r.source, name: r.name, venue: r.venue, city: r.city, state: r.state, date: r.date, game: r.game, players: r.players, entry: r.entry, places: JSON.parse(r.places || '[]'), url: r.url }));
  const all = own.concat(imp);
  const keep = all.filter(r => (r.players || 0) >= min);
  // fillStates: a state with no tournament that big still gets its best-attended one, so every state has something.
  if (fillStates) {
    const have = new Set(keep.map(r => r.state)), best = new Map();
    for (const r of all) if (!have.has(r.state) && (!best.has(r.state) || (r.players || 0) > (best.get(r.state).players || 0))) best.set(r.state, r);
    keep.push(...best.values());
  }
  return keep.sort((a, b) => b.date.localeCompare(a.date) || (b.players || 0) - (a.players || 0));
}

// One result by its id ("dp123" = imported from DigitalPool, a number = sent in on the site), for links in the email.
export function getOne(db, id) {
  const m = String(id || '').match(/^(dp|cu-)([\w-]{1,80})$/);
  if (m) {
    const r = db.prepare(`SELECT * FROM imported_results WHERE source=? AND source_id=? AND hidden=0`).get(m[1] === 'dp' ? 'digitalpool' : 'curated', m[2]);
    return r ? { id: rid(r), source: r.source, name: r.name, venue: r.venue, city: r.city, state: r.state, date: r.date, game: r.game, players: r.players,
      entry: r.entry, added: r.added, places: JSON.parse(r.places || '[]'), url: r.url, hasPhoto: false } : null;
  }
  if (!/^\d+$/.test(String(id || ''))) return null;
  const r = db.prepare(`SELECT ${COLS} FROM tournament_results WHERE id=? AND status='approved'`).get(Number(id));
  return r ? { ...publicRow(r), source: 'site' } : null;
}
