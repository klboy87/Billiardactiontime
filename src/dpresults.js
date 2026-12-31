// Tournament results imported from DigitalPool (digitalpool.com), the bracket software many US pool rooms run
// their tournaments on. Its public data feed lists finished public tournaments with the room, city, state, game,
// field size, the top finishers and payouts. The server pulls them on its own (see startResultsImport), so the
// Tournament Results page fills itself. Only names and places are read: never players' emails or phone numbers.
import { normalizeState } from './normalize.js';
import fsModule from 'node:fs';
const require_fs = () => fsModule;

const API = 'https://api-nyc.digitalpool.com/v1/graphql';
const PAGE = 200;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS imported_results (
  source TEXT NOT NULL, source_id TEXT NOT NULL,
  name TEXT NOT NULL, venue TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL,
  date TEXT NOT NULL, game TEXT, players INTEGER, entry TEXT, added TEXT,
  places TEXT NOT NULL,              -- JSON [{place, name, payout}]
  url TEXT, hidden INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_imported_results_date ON imported_results(date);
CREATE INDEX IF NOT EXISTS idx_imported_results_state_date ON imported_results(state, date);
CREATE TABLE IF NOT EXISTS results_import_marks (key TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')));
`;

const GAMES = { EIGHT_BALL: '8-Ball', NINE_BALL: '9-Ball', TEN_BALL: '10-Ball', ONE_POCKET: 'One Pocket', BANK_POOL: 'Bank Pool',
  STRAIGHT_POOL: 'Straight Pool', SEVEN_BALL: '7-Ball', SIX_BALL: '6-Ball', SCOTCH_DOUBLES: 'Scotch Doubles', CHINESE_EIGHT_BALL: 'Chinese 8-Ball',
  BLACKBALL: 'Blackball', SNOOKER: 'Snooker', THREE_CUSHION: '3-Cushion', ARTISTIC_POOL: 'Artistic Pool' };
const game = g => GAMES[g] || (g ? String(g).toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : null);

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const money = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[$,]/g, ''));
  return Number.isFinite(n) && n > 0 ? '$' + (Number.isInteger(n) ? n : n.toFixed(2)) : null;
};
// The local calendar date the tournament was played (DigitalPool stores times in UTC plus the room's time zone).
function localDate(iso, tz) {
  const d = new Date(iso);
  if (isNaN(d)) return null;
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch { return d.toISOString().slice(0, 10); }
}

const QUERY = `query Results($from: timestamptz!, $to: timestamptz!, $offset: Int!, $limit: Int!) {
  tournaments(order_by: {start_date_time: asc, id: asc}, offset: $offset, limit: $limit, where: {
    status: {_eq: COMPLETED}, is_public: {_eq: true}, is_test: {_neq: true},
    start_date_time: {_gte: $from, _lt: $to}, venue: {country: {_in: ["US", "USA", "United States"]}}
  }) {
    id slug name timezone start_date_time game_type entry_fee added_money
    venue { name city region }
    tournament_players_aggregate { aggregate { count } }
    tournament_players(where: {place: {_in: ["1", "2", "3"]}}, order_by: {place: asc}) { name place team_id team { name is_custom_name players(order_by: {id: asc}) { name } } }
    tournament_payouts(where: {place: {_in: ["1", "2", "3"]}}, order_by: {place: asc}) { place money }
  }
}`;

async function fetchPage(from, to, offset, fetchImpl = fetch) {
  const r = await fetchImpl(API, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'BilliardActionTime-results/1.0' },
    body: JSON.stringify({ query: QUERY, variables: { from, to, offset, limit: PAGE } }), signal: AbortSignal.timeout(60_000)
  });
  if (!r.ok) throw new Error(`DigitalPool HTTP ${r.status}`);
  const j = await r.json();
  if (j.errors) throw new Error('DigitalPool: ' + (j.errors[0]?.message || 'query error'));
  return j.data.tournaments;
}

const NAME_MAX = 300;
// Doubles, scotch doubles and team events: DigitalPool keeps the partners on the team, so list every player by full name
// ("Sam Lopez & Miguel Munoz"; a custom team name goes first: "Chew Crew (A, B & C)"). Singles: the player's name.
const joinNames = list => list.length <= 2 ? list.join(' & ') : list.slice(0, -1).join(', ') + ' & ' + list[list.length - 1];
export function entrantName(p) {
  const own = clean(p.name, NAME_MAX), team = p.team;
  const members = [...new Set((team?.players || []).map(x => clean(x.name, 80)).filter(Boolean))];
  if (members.length < 2) return own || clean(team?.name, NAME_MAX);
  const names = joinNames(members);
  return clean(team.is_custom_name && team.name ? `${team.name} (${names})` : names, NAME_MAX);
}

// Turn one DigitalPool tournament into a results row, or null when it can't be placed (no US state, no winner).
export function toRow(t) {
  const state = normalizeState(t.venue?.region);
  const date = localDate(t.start_date_time, t.timezone);
  const players = (t.tournament_players || []).filter(p => clean(p.name, NAME_MAX));
  if (!state || !date || !players.some(p => String(p.place) === '1')) return null;
  const pay = {};
  for (const p of t.tournament_payouts || []) if (!pay[p.place] && money(p.money)) pay[p.place] = money(p.money);
  const places = [];
  for (const n of ['1', '2', '3']) {
    const seen = new Set();
    for (const p of players.filter(x => String(x.place) === n)) {   // every team or player tied at this place
      const name = entrantName(p), key = p.team_id ? 'team' + p.team_id : name.toLowerCase();
      if (!name || seen.has(key) || seen.size >= 8) continue;
      seen.add(key);
      places.push({ place: Number(n), name, payout: pay[n] || null });
    }
  }
  return {
    source: 'digitalpool', source_id: String(t.id), name: clean(t.name, 150) || 'Tournament', venue: clean(t.venue?.name, 120) || 'Venue not listed',
    city: clean(t.venue?.city, 80), state, date, game: game(t.game_type), players: t.tournament_players_aggregate?.aggregate?.count || null,
    entry: money(t.entry_fee), added: money(t.added_money), places: JSON.stringify(places),
    url: t.slug ? `https://digitalpool.com/tournaments/${encodeURIComponent(t.slug)}` : null
  };
}

export function saveRows(db, rows) {
  const st = db.prepare(`INSERT INTO imported_results (source,source_id,name,venue,city,state,date,game,players,entry,added,places,url)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(source, source_id) DO UPDATE SET name=excluded.name, venue=excluded.venue, city=excluded.city, state=excluded.state, date=excluded.date,
      game=excluded.game, players=excluded.players, entry=excluded.entry, added=excluded.added, places=excluded.places, url=excluded.url, updated_at=datetime('now')`);
  db.exec('BEGIN');
  try { for (const r of rows) st.run(r.source, r.source_id, r.name, r.venue, r.city, r.state, r.date, r.game, r.players, r.entry, r.added, r.places, r.url); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Import every finished tournament that started between two dates (YYYY-MM-DD, end exclusive).
export async function importRange(db, fromDay, toDay, { fetchImpl, pauseMs = 400 } = {}) {
  let offset = 0, seen = 0, saved = 0;
  for (;;) {
    const page = await fetchPage(fromDay + 'T00:00:00Z', toDay + 'T12:00:00Z', offset, fetchImpl);
    seen += page.length;
    const rows = page.map(toRow).filter(Boolean);
    if (rows.length) saveRows(db, rows);
    saved += rows.length;
    if (page.length < PAGE) break;
    offset += PAGE;
    await new Promise(r => setTimeout(r, pauseMs));   // go easy on their server
  }
  return { seen, saved };
}

const day = (d, n = 0) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Runs inside the server: on first start, fill in the results since BACKFILL_FROM a week at a time; after that,
// re-check the last 10 days once a day (rooms often finish entering results a day or two later).
export function startResultsImport(db, { log = () => {}, backfillFrom = process.env.RESULTS_BACKFILL_FROM || '2026-01-01' } = {}) {
  let busy = false;
  const run = async () => {
    if (busy) return; busy = true;
    try {
      const today = day(new Date());
      const oldest = db.prepare(`SELECT MIN(date) d FROM imported_results WHERE source='digitalpool'`).get().d;
      const teamsMark = 'team-names-v1';   // one time: re-import everything so past doubles/team results list every player
      const needTeams = oldest && !db.prepare('SELECT 1 FROM results_import_marks WHERE key = ?').get(teamsMark);
      if (!oldest || oldest > day(backfillFrom, 3) || needTeams) {          // backfill, newest weeks first
        for (let to = day(today, 1); to > backfillFrom; to = day(to, -7)) {
          const from = day(to, -7) < backfillFrom ? backfillFrom : day(to, -7);
          const r = await importRange(db, from, to);
          log(`results import ${from}..${to}: ${r.saved} saved of ${r.seen}`);
        }
        db.prepare('INSERT OR IGNORE INTO results_import_marks (key) VALUES (?)').run(teamsMark);
      } else {
        const r = await importRange(db, day(today, -10), day(today, 1));
        log(`results import (last 10 days): ${r.saved} saved of ${r.seen}`);
      }
      // Evening tournaments just before the start date land on the day before in local time; keep months whole.
      db.prepare(`DELETE FROM imported_results WHERE source='digitalpool' AND date < ?`).run(backfillFrom);
    } catch (e) { log('results import error: ' + e.message); }
    finally { busy = false; }
  };
  // Once at start, then once a day at 3:00 AM Detroit time, before the nightly update saves the email copy (~3:45 AM)
  // and the morning email goes out (6:39 AM).
  setTimeout(run, 30_000).unref?.();
  let lastDay = null;
  setInterval(() => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Detroit', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
    const today = `${p.year}-${p.month}-${p.day}`, mins = Number(p.hour) * 60 + Number(p.minute);
    if (mins >= 3 * 60 && lastDay !== today) { lastDay = today; run(); }
  }, 10 * 60_000).unref?.();
  return run;
}

export const rid = r => (r.source === 'curated' ? 'cu-' : 'dp') + r.source_id;   // public id of an imported result
const parse = r => ({ id: rid(r), source: r.source, name: r.name, venue: r.venue, city: r.city, state: r.state, date: r.date, game: r.game,
  players: r.players, entry: r.entry, added: r.added, places: JSON.parse(r.places || '[]'), url: r.url, hasPhoto: false });

export function listImported(db, { month, state, limit = 5000 } = {}) {
  const where = ['hidden=0'], args = [];
  if (month) { where.push(`substr(date,1,7)=?`); args.push(month); }
  if (state) { where.push('state=?'); args.push(state); }
  return db.prepare(`SELECT * FROM imported_results WHERE ${where.join(' AND ')} ORDER BY date DESC, name LIMIT ?`).all(...args, limit).map(parse);
}

// Results added by hand from official sources (content/results/*.json), e.g. tours that don't use DigitalPool.
// Loaded (and refreshed) at server start; removing an entry from a file removes it from the Results tab.
export function loadCurated(db, dir) {
  const fs = require_fs();
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { return 0; }
  const rows = [];
  for (const f of files) {
    let j; try { j = JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8')); } catch { continue; }
    for (const r of j.results || []) {
      const state = normalizeState(r.state);
      if (!r.id || !r.name || !state || !/^\d{4}-\d{2}-\d{2}$/.test(r.date || '') || !(r.places || []).length) continue;
      rows.push({ source: 'curated', source_id: String(r.id), name: clean(r.name, 150), venue: clean(r.venue, 120) || 'Venue not listed', city: clean(r.city, 80), state, date: r.date,
        game: r.game || null, players: r.players || null, entry: r.entry || null, added: r.added || null,
        places: JSON.stringify(r.places.map(p => ({ place: Number(p.place), name: clean(p.name, NAME_MAX), payout: p.payout || null }))), url: r.url || null });
    }
  }
  db.exec(`DELETE FROM imported_results WHERE source='curated'`);
  if (rows.length) saveRows(db, rows);
  return rows.length;
}
