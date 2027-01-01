import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { slugify, zip5 } from './normalize.js';
import { SCHEMA as MATCH_SCHEMA } from './matches.js';
import { SCHEMA as MONEY_SCHEMA } from './moneymatches.js';
import { SCHEMA as RESULTS_SCHEMA } from './tresults.js';
import { SCHEMA as IMPORTED_RESULTS_SCHEMA } from './dpresults.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS venues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT, city TEXT, state TEXT, zip TEXT, phone TEXT, website TEXT,
  lat REAL, lng REAL, tables INTEGER,
  geocode_status TEXT,            -- source | census | zip | failed | NULL (not tried yet)
  geocode_tried_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  name TEXT NOT NULL,
  date TEXT NOT NULL,             -- YYYY-MM-DD
  time TEXT,                      -- HH:MM or NULL
  game TEXT NOT NULL, game_raw TEXT,
  entry REAL, added REAL, race TEXT, format TEXT, player_limit INTEGER,
  level TEXT NOT NULL DEFAULT 'open',
  table_size TEXT,
  director_name TEXT, director_phone TEXT, director_email TEXT,
  registration_url TEXT, website TEXT, notes TEXT,
  flyer_url TEXT, flyer_data TEXT,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  status TEXT NOT NULL DEFAULT 'published',   -- published | pending | removed | rejected
  verified INTEGER NOT NULL DEFAULT 0,
  hash TEXT,
  last_seen_run INTEGER,
  source_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source, external_id)
);
CREATE INDEX IF NOT EXISTS idx_t_date ON tournaments(date, status);
CREATE INDEX IF NOT EXISTS idx_t_venue ON tournaments(venue_id);
CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL, mode TEXT NOT NULL,
  started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT NOT NULL DEFAULT 'running',     -- running | ok | error
  fetched INTEGER DEFAULT 0, inserted INTEGER DEFAULT 0, updated INTEGER DEFAULT 0,
  unchanged INTEGER DEFAULT 0, removed INTEGER DEFAULT 0, skipped INTEGER DEFAULT 0,
  message TEXT
);
CREATE TABLE IF NOT EXISTS sync_state (
  source TEXT PRIMARY KEY, last_success_at TEXT
);
CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
  email TEXT NOT NULL, name TEXT, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tournament_id INTEGER NOT NULL REFERENCES tournaments(id),
  message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Mailing list for The Weekly Rack printed newsletter (/mail-club, /signup). One row per name + street + ZIP; a repeat signup updates it.
CREATE TABLE IF NOT EXISTS mail_addresses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, addr_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, street TEXT NOT NULL, street2 TEXT,
  city TEXT NOT NULL, state TEXT NOT NULL, zip TEXT NOT NULL, email TEXT, campaign TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Phone numbers from the in-person sign-up page (/signup), kept as 10 US digits. Private: admin only.
CREATE TABLE IF NOT EXISTS phone_numbers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL UNIQUE, email TEXT, name TEXT, campaign TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Mosconi Cup 2026 "Pick the winner": one pick per visitor (salted hash, never a raw IP); email is kept in subscribers.
CREATE TABLE IF NOT EXISTS mosconi_picks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, visitor TEXT NOT NULL UNIQUE, team TEXT NOT NULL, score TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Mosconi Cup 2026 watch parties submitted by halls/bars. Nothing is public until the owner approves it (status 'approved').
CREATE TABLE IF NOT EXISTS watch_parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT, hall TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, days TEXT NOT NULL,
  link TEXT, email TEXT, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- one row per (day, visitor) so re-visits the same day don't inflate the count;
-- visitor is a salted hash, never a raw IP, so nothing identifying is stored.
CREATE TABLE IF NOT EXISTS pageviews (
  day TEXT NOT NULL, visitor TEXT NOT NULL,
  PRIMARY KEY (day, visitor)
);
CREATE INDEX IF NOT EXISTS idx_pv_day ON pageviews(day);
-- which page each visitor viewed and where they came from, one row per (day, visitor, page).
-- Same privacy rules as pageviews: visitor is the salted daily hash, no IPs stored.
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL, visitor TEXT NOT NULL, page TEXT NOT NULL, source TEXT NOT NULL,
  PRIMARY KEY (day, visitor, page)
);
CREATE INDEX IF NOT EXISTS idx_visits_day ON visits(day);
-- Bots, crawlers, scripts and our own site checks (they are never counted as visitors): hits per name per day.
CREATE TABLE IF NOT EXISTS results_state_views (day TEXT NOT NULL, visitor TEXT NOT NULL, state TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, visitor, state));
CREATE TABLE IF NOT EXISTS site_searches (day TEXT NOT NULL, q TEXT NOT NULL, searches INTEGER NOT NULL DEFAULT 0, results INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, q));
CREATE TABLE IF NOT EXISTS bot_hits (
  day TEXT NOT NULL, bot TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, bot)
);
-- utm_campaign tag a visitor arrived with (e.g. mosconi2026, bio), one row per (day, visitor, campaign); same privacy rules.
CREATE TABLE IF NOT EXISTS campaign_visits (
  day TEXT NOT NULL, visitor TEXT NOT NULL, campaign TEXT NOT NULL, source TEXT NOT NULL,
  PRIMARY KEY (day, visitor, campaign)
);
-- which articles (/guides/<slug>) each visitor read, one row per (day, visitor, slug); same privacy rules.
-- Feeds "Most read this week" in the weekly email.
CREATE TABLE IF NOT EXISTS article_views (
  day TEXT NOT NULL, visitor TEXT NOT NULL, slug TEXT NOT NULL,
  PRIMARY KEY (day, visitor, slug)
);
CREATE INDEX IF NOT EXISTS idx_article_views_day ON article_views(day);
-- Clicks on sponsor ads (the banner links to /go/<sponsor>). One row per (day, visitor, sponsor, page the click came
-- from), with a running click count. Visitor is the salted daily hash; no IPs stored.
CREATE TABLE IF NOT EXISTS sponsor_clicks (
  day TEXT NOT NULL, visitor TEXT NOT NULL, sponsor TEXT NOT NULL, page TEXT NOT NULL, clicks INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, visitor, sponsor, page)
);
CREATE INDEX IF NOT EXISTS idx_sponsor_clicks_day ON sponsor_clicks(day);
-- Shot Line app invite list (Dec 2026). Kept apart from the daily email list on purpose: the owner sends
-- the invite to these people separately. "spot" is where they signed up (home, invite page).
-- Visitor location (country + US state/region) per visitor per day, from our own IP lookup (src/geoip.js).
-- The IP address itself is never stored.
CREATE TABLE IF NOT EXISTS visit_geo (
  day TEXT NOT NULL, visitor TEXT NOT NULL, country TEXT, country_name TEXT, region TEXT,
  PRIMARY KEY (day, visitor)
);
CREATE INDEX IF NOT EXISTS idx_visit_geo_day ON visit_geo(day);
-- Time on site: visible time and page views per visitor per page per day (from public/engage.js).
-- last_at (ms) tells which page was the visitor's last that day (their exit page).
CREATE TABLE IF NOT EXISTS page_time (
  day TEXT NOT NULL, visitor TEXT NOT NULL, page TEXT NOT NULL, ms INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, last_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, visitor, page)
);
CREATE INDEX IF NOT EXISTS idx_page_time_day ON page_time(day);
CREATE TABLE IF NOT EXISTS shotline_invites (
  email TEXT PRIMARY KEY, spot TEXT, visitor TEXT, day TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Staking Board: players offer pieces of their action; backers claim pieces. The site only keeps
-- the record -- money is held by the named stakeholder and paid between people off the site.
CREATE TABLE IF NOT EXISTS stakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player TEXT NOT NULL, opponent TEXT, game TEXT NOT NULL, race TEXT,
  bet REAL NOT NULL,              -- amount a side
  offered REAL NOT NULL,          -- % of the player's action for sale
  markup REAL NOT NULL DEFAULT 1,
  date TEXT NOT NULL, time TEXT,
  venue TEXT, city TEXT, state TEXT,
  stakeholder TEXT, contact TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | open | settled | cancelled | rejected
  result TEXT, score TEXT,                  -- won | lost, and e.g. "11-7"
  manage_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_stakes_status ON stakes(status, date);
CREATE TABLE IF NOT EXISTS stake_pieces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stake_id INTEGER NOT NULL REFERENCES stakes(id),
  backer TEXT NOT NULL, percent REAL NOT NULL,
  contact TEXT,                   -- private: only the poster and admin see it
  paid INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pieces_stake ON stake_pieces(stake_id);
-- Calcutta / live auctions. Records only: no money is taken or paid out by the site.
CREATE TABLE IF NOT EXISTS auctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, starts_at TEXT,
  mode TEXT NOT NULL DEFAULT 'live',          -- live (one player at a time) | silent (all at once)
  status TEXT NOT NULL DEFAULT 'setup',       -- setup | running | paused | done
  listed INTEGER NOT NULL DEFAULT 0,
  min_bid REAL NOT NULL DEFAULT 5, increment REAL NOT NULL DEFAULT 5,
  bid_seconds INTEGER NOT NULL DEFAULT 30,    -- live: clock for each player
  reset_seconds INTEGER NOT NULL DEFAULT 15,  -- a late bid pushes the clock back up to this
  silent_minutes INTEGER NOT NULL DEFAULT 60,
  house_cut REAL NOT NULL DEFAULT 0, payouts TEXT NOT NULL DEFAULT '[]',
  current_item INTEGER, paused_left_ms INTEGER, next_at INTEGER,
  host_hash TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS auction_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, auction_id INTEGER NOT NULL REFERENCES auctions(id),
  name TEXT NOT NULL, note TEXT, sort INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'waiting',     -- waiting | open | sold | unsold
  ends_at INTEGER, high_bid REAL, high_bidder INTEGER, finish INTEGER
);
CREATE INDEX IF NOT EXISTS idx_aitems ON auction_items(auction_id, sort);
CREATE TABLE IF NOT EXISTS auction_bidders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, auction_id INTEGER NOT NULL REFERENCES auctions(id),
  name TEXT NOT NULL, name_key TEXT NOT NULL, token_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (auction_id, name_key)
);
CREATE TABLE IF NOT EXISTS auction_bids (
  id INTEGER PRIMARY KEY AUTOINCREMENT, auction_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
  bidder_id INTEGER NOT NULL, amount REAL NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_abids ON auction_bids(item_id, id);
CREATE TABLE IF NOT EXISTS auction_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT, auction_id INTEGER NOT NULL,
  name TEXT NOT NULL, host INTEGER NOT NULL DEFAULT 0, text TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_achat ON auction_chat(auction_id, id);
CREATE TABLE IF NOT EXISTS indexnow_sent (url TEXT PRIMARY KEY, at TEXT NOT NULL DEFAULT (datetime('now')));   -- pages already announced to IndexNow
CREATE TABLE IF NOT EXISTS promotions (            -- paid "Featured" listings, kept apart from synced data
  tournament_id INTEGER PRIMARY KEY, until TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS going (
  tournament_id INTEGER NOT NULL, voter TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (tournament_id, voter)
);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(SCHEMA);
  db.exec(MATCH_SCHEMA);
  db.exec(MONEY_SCHEMA);
  db.exec(RESULTS_SCHEMA);
  db.exec(IMPORTED_RESULTS_SCHEMA);
  // Columns added after launch: add them to databases created before they existed.
  for (const sql of ['ALTER TABLE visits ADD COLUMN views INTEGER NOT NULL DEFAULT 1',   // every page view, not just once per person per page per day
    'ALTER TABLE visit_geo ADD COLUMN org TEXT', 'ALTER TABLE visit_geo ADD COLUMN hosting INTEGER',   // network owner; 1 = cloud/hosting (bots), 0 = home/phone
    'ALTER TABLE auctions ADD COLUMN ends_ms INTEGER', 'ALTER TABLE auctions ADD COLUMN starts_ms INTEGER',
    'ALTER TABLE stakes ADD COLUMN prev_status TEXT',
    'ALTER TABLE auctions ADD COLUMN prev_status TEXT',                          // status before it was archived                            // status before it was archived
    'ALTER TABLE stake_pieces ADD COLUMN paid_in INTEGER NOT NULL DEFAULT 0',   // backer paid for their piece
    'ALTER TABLE match_posts ADD COLUMN prev_status TEXT',                       // Match Finder archive
    'ALTER TABLE match_posts ADD COLUMN archived_by TEXT', 'ALTER TABLE match_posts ADD COLUMN archived_at TEXT',
    'ALTER TABLE match_comments ADD COLUMN contact TEXT',
    'ALTER TABLE tournaments ADD COLUMN source_url TEXT',            // the listing's own page on the site it came from
    'ALTER TABLE stakes ADD COLUMN money_match_id INTEGER',          // Staking Board post linked to a money match
    'ALTER TABLE subscribers ADD COLUMN campaign TEXT']) {            // utm_campaign the subscriber arrived with that day
    try { db.exec(sql); } catch { /* already there */ }
  }
  db.exec("UPDATE match_posts SET prev_status=COALESCE(prev_status,'open'), status='archived', archived_by=COALESCE(archived_by,'admin') WHERE status='removed'");
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

export const nowIso = () => new Date().toISOString();
// "Today" for listings is the US Pacific date, so an evening's tournaments stay listed until midnight on the
// West Coast instead of disappearing at 8 pm Eastern when UTC rolls over.
const pacificDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
export const todayIso = () => pacificDay.format(new Date());

export function venueKey(v) {
  const addr = slugify(v.address), z = zip5(v.zip);
  if (addr && z) return `a:${addr}|${z}`;
  return `n:${slugify(v.name)}|${slugify(v.city)}|${v.state || ''}`;
}

export function upsertVenue(db, v) {
  const key = venueKey(v);
  const row = db.prepare('SELECT * FROM venues WHERE key=?').get(key);
  if (!row) {
    const hasGeo = v.lat != null && v.lng != null;
    const r = db.prepare(`INSERT INTO venues (key,name,address,city,state,zip,phone,website,lat,lng,tables,geocode_status)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(key, v.name, v.address || null, v.city || null, v.state || null, v.zip || null,
      v.phone || null, v.website || null, hasGeo ? v.lat : null, hasGeo ? v.lng : null, v.tables ?? null, hasGeo ? 'source' : null);
    return Number(r.lastInsertRowid);
  }
  const hasGeo = v.lat != null && v.lng != null;
  db.prepare(`UPDATE venues SET name=?, address=COALESCE(?,address), city=COALESCE(?,city), state=COALESCE(?,state), zip=COALESCE(?,zip),
      phone=COALESCE(?,phone), website=COALESCE(?,website), tables=COALESCE(?,tables),
      lat=CASE WHEN ? THEN ? ELSE lat END, lng=CASE WHEN ? THEN ? ELSE lng END,
      geocode_status=CASE WHEN ? THEN 'source' ELSE geocode_status END,
      updated_at=datetime('now') WHERE id=?`)
    .run(v.name, v.address || null, v.city || null, v.state || null, v.zip || null, v.phone || null, v.website || null, v.tables ?? null,
      hasGeo ? 1 : 0, v.lat, hasGeo ? 1 : 0, v.lng, hasGeo ? 1 : 0, row.id);
  return row.id;
}

const FIELDS = ['name', 'date', 'time', 'game', 'gameRaw', 'entry', 'added', 'race', 'format', 'playerLimit', 'level', 'tableSize',
  'directorName', 'directorPhone', 'directorEmail', 'registrationUrl', 'website', 'notes', 'flyerUrl', 'sourceUrl'];
const COLS = { gameRaw: 'game_raw', playerLimit: 'player_limit', tableSize: 'table_size', directorName: 'director_name',
  directorPhone: 'director_phone', directorEmail: 'director_email', registrationUrl: 'registration_url', flyerUrl: 'flyer_url', sourceUrl: 'source_url' };
const col = f => COLS[f] || f;

export function contentHash(t, venueId) {
  const o = FIELDS.filter(f => f !== 'sourceUrl').map(f => t[f] ?? null);
  o.push(venueId);
  if (t.sourceUrl) o.push(t.sourceUrl);   // only when set, so listings without one keep their old hash
  return crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex');
}

// Insert or update one mapped record from a sync source. Returns 'inserted' | 'updated' | 'unchanged' | 'removed'.
export function upsertSourceTournament(db, source, t, { runId, verified }) {
  const venueId = upsertVenue(db, t.venue);
  const externalId = t.externalId || 'auto:' + crypto.createHash('sha1').update(`${t.name}|${t.date}|${venueKey(t.venue)}`).digest('hex').slice(0, 16);
  const hash = contentHash(t, venueId);
  const row = db.prepare('SELECT id, hash, status FROM tournaments WHERE source=? AND external_id=?').get(source, externalId);

  if (!row) {
    db.prepare(`INSERT INTO tournaments (source, external_id, ${FIELDS.map(col).join(',')}, venue_id, status, verified, hash, last_seen_run, source_updated_at)
      VALUES (?,?,${FIELDS.map(() => '?').join(',')},?,?,?,?,?,?)`)
      .run(source, externalId, ...FIELDS.map(f => t[f] ?? null), venueId, t.removed ? 'removed' : 'published', verified ? 1 : 0, hash, runId ?? null, t.updatedAt);
    return t.removed ? 'removed' : 'inserted';
  }
  if (row.status === 'rejected') { // an admin rejected it: keep it hidden
    db.prepare('UPDATE tournaments SET last_seen_run=? WHERE id=?').run(runId ?? null, row.id);
    return 'unchanged';
  }
  if (t.removed) {
    db.prepare("UPDATE tournaments SET status='removed', last_seen_run=?, updated_at=datetime('now') WHERE id=?").run(runId ?? null, row.id);
    return row.status === 'removed' ? 'unchanged' : 'removed';
  }
  const restored = row.status === 'removed';
  if (row.hash === hash && !restored) {
    db.prepare('UPDATE tournaments SET last_seen_run=? WHERE id=?').run(runId ?? null, row.id);
    return 'unchanged';
  }
  db.prepare(`UPDATE tournaments SET ${FIELDS.map(f => col(f) + '=?').join(',')}, venue_id=?, status='published', verified=?, hash=?, last_seen_run=?,
      source_updated_at=?, updated_at=datetime('now') WHERE id=?`)
    .run(...FIELDS.map(f => t[f] ?? null), venueId, verified ? 1 : 0, hash, runId ?? null, t.updatedAt, row.id);
  return 'updated';
}

// Visitor-submitted tournaments start as "pending" until an admin approves them.
export function createLocalTournament(db, t, flyerData) {
  const venueId = upsertVenue(db, t.venue);
  const hash = contentHash(t, venueId);
  const r = db.prepare(`INSERT INTO tournaments (source, external_id, ${FIELDS.map(col).join(',')}, flyer_data, venue_id, status, verified, hash)
    VALUES ('local', ?, ${FIELDS.map(() => '?').join(',')}, ?, ?, 'pending', 0, ?)`)
    .run(crypto.randomUUID(), ...FIELDS.map(f => t[f] ?? null), flyerData || null, venueId, hash);
  return Number(r.lastInsertRowid);
}

// Every tournament column but flyer_data (stored flyer pictures are big; pages only need to know one exists).
const SELECT = `SELECT t.id, t.source, t.external_id, t.name, t.date, t.time, t.game, t.game_raw, t.entry, t.added, t.race, t.format, t.player_limit, t.level, t.table_size, t.director_name, t.director_phone, t.director_email, t.registration_url, t.website, t.notes, t.flyer_url, t.venue_id, t.status, t.verified, t.hash, t.last_seen_run, t.source_updated_at, t.created_at, t.updated_at, t.source_url,
  (t.flyer_data IS NOT NULL AND t.flyer_data != '') AS has_flyer, v.name AS v_name, v.address AS v_address, v.city AS v_city, v.state AS v_state, v.zip AS v_zip,
  v.phone AS v_phone, v.website AS v_website, v.lat AS v_lat, v.lng AS v_lng, v.tables AS v_tables
  FROM tournaments t JOIN venues v ON v.id = t.venue_id`;

export function shape(r) {
  return {
    id: r.id, name: r.name, date: r.date, time: r.time, game: r.game, gameRaw: r.game_raw,
    entry: r.entry, added: r.added, race: r.race, format: r.format, limit: r.player_limit, level: r.level, tableSize: r.table_size,
    director: { name: r.director_name, phone: r.director_phone, email: r.director_email },
    registrationUrl: r.registration_url, website: r.website, notes: r.notes, sourceUrl: r.source_url,
    flyerUrl: r.flyer_url, hasFlyer: !!(r.has_flyer ?? r.flyer_data), verified: !!r.verified, status: r.status, source: r.source,
    updatedAt: r.updated_at, createdAt: r.created_at,
    venue: { id: r.venue_id, name: r.v_name, address: r.v_address, city: r.v_city, state: r.v_state, zip: r.v_zip, phone: r.v_phone,
      website: r.v_website, lat: r.v_lat, lng: r.v_lng, tables: r.v_tables }
  };
}

export function listTournaments(db, { from = todayIso(), to = '9999-12-31', state = '', limit = 20000 } = {}) {
  const rows = db.prepare(`${SELECT} WHERE t.status IN ('published','pending') AND t.date >= ? AND t.date <= ?
    AND (? = '' OR v.state = ?) ORDER BY t.date, COALESCE(t.time,'99:99'), t.id LIMIT ?`).all(from, to, state, state, limit);
  return rows.map(shape);
}

// Past-tournament archive: published events that already happened, newest first.
export function listPastTournaments(db, { state = '', limit = 30, offset = 0 } = {}) {
  const rows = db.prepare(`${SELECT} WHERE t.status = 'published' AND t.date < ?
    AND (? = '' OR v.state = ?) ORDER BY t.date DESC, COALESCE(t.time,'99:99') DESC, t.id DESC LIMIT ? OFFSET ?`)
    .all(todayIso(), state, state, limit, offset);
  return rows.map(shape);
}
export function countPastTournaments(db, { state = '' } = {}) {
  return db.prepare(`SELECT COUNT(*) n FROM tournaments t JOIN venues v ON v.id = t.venue_id
    WHERE t.status = 'published' AND t.date < ? AND (? = '' OR v.state = ?)`).get(todayIso(), state, state).n;
}

export function getTournament(db, id, { includeHidden = false } = {}) {
  const r = db.prepare(`${SELECT} WHERE t.id = ?`).get(id);
  if (!r) return null;
  if (!includeHidden && !['published', 'pending'].includes(r.status)) return null;
  return shape(r);
}

// Our own copy of a flyer (a data: URL). Feed refreshes never touch it.
export function saveFlyer(db, id, dataUrl) { db.prepare('UPDATE tournaments SET flyer_data=? WHERE id=?').run(dataUrl, id); }
// Upcoming published listings whose flyer we haven't copied yet.
export function flyersToCopy(db, limit = 5) {
  return db.prepare("SELECT id, flyer_url FROM tournaments WHERE status='published' AND flyer_data IS NULL AND flyer_url LIKE 'https://%' AND date >= date('now') ORDER BY date LIMIT ?").all(limit);
}

export function getFlyer(db, id) {
  const r = db.prepare("SELECT flyer_data FROM tournaments WHERE id=? AND status IN ('published','pending')").get(id);
  return r ? r.flyer_data : null;
}

export function listPending(db) {
  return db.prepare(`${SELECT} WHERE t.status='pending' ORDER BY t.created_at DESC LIMIT 200`).all().map(shape);
}

export function setStatus(db, id, status, verified) {
  const r = db.prepare("UPDATE tournaments SET status=?, verified=COALESCE(?,verified), updated_at=datetime('now') WHERE id=?")
    .run(status, verified ?? null, id);
  return r.changes > 0;
}

const EDITABLE = { name: 'name', date: 'date', time: 'time', game: 'game', entry: 'entry', added: 'added', race: 'race', format: 'format', notes: 'notes' };
export function editTournament(db, id, patch) {
  const sets = [], vals = [];
  for (const [k, c] of Object.entries(EDITABLE)) if (k in patch) { sets.push(`${c}=?`); vals.push(patch[k]); }
  if (!sets.length) return false;
  const r = db.prepare(`UPDATE tournaments SET ${sets.join(',')}, updated_at=datetime('now') WHERE id=?`).run(...vals, id);
  return r.changes > 0;
}

export function summary(db) {
  const one = (sql, ...a) => db.prepare(sql).get(...a).n;
  return {
    published: one("SELECT COUNT(*) n FROM tournaments WHERE status='published'"),
    upcoming: one("SELECT COUNT(*) n FROM tournaments WHERE status IN ('published','pending') AND date >= ?", todayIso()),
    pending: one("SELECT COUNT(*) n FROM tournaments WHERE status='pending'"),
    removed: one("SELECT COUNT(*) n FROM tournaments WHERE status='removed'"),
    venues: one('SELECT COUNT(*) n FROM venues'),
    venuesWithoutCoordinates: one('SELECT COUNT(*) n FROM venues WHERE lat IS NULL'),
    // In-person sign-ups (/signup) get the daily email but are counted on their own, not in subscribers.
    subscribers: one("SELECT COUNT(*) n FROM subscribers WHERE campaign IS NOT 'in-person'"),
    inPerson: one("SELECT COUNT(*) n FROM subscribers WHERE campaign = 'in-person'"),
    mailAddresses: one('SELECT COUNT(*) n FROM mail_addresses'),
    phones: one('SELECT COUNT(*) n FROM phone_numbers'),
    recentRuns: db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 10').all(),
    claims: db.prepare(`SELECT c.id, c.email, c.name, c.created_at, c.tournament_id, t.name AS tournament FROM claims c JOIN tournaments t ON t.id=c.tournament_id
      WHERE c.status='new' ORDER BY c.id DESC LIMIT 20`).all(),
    reports: db.prepare(`SELECT r.id, r.message, r.created_at, r.tournament_id, t.name AS tournament FROM reports r JOIN tournaments t ON t.id=r.tournament_id
      WHERE r.status='new' ORDER BY r.id DESC LIMIT 20`).all()
  };
}

export function addClaim(db, tournamentId, email, name) {
  db.prepare('INSERT INTO claims (tournament_id, email, name) VALUES (?,?,?)').run(tournamentId, email, name || null);
}
export function addReport(db, tournamentId, message) {
  db.prepare('INSERT INTO reports (tournament_id, message) VALUES (?,?)').run(tournamentId, message);
}
export function listSubscribers(db) {
  return db.prepare('SELECT email, created_at AS createdAt FROM subscribers ORDER BY id').all();
}
export function removeSubscriber(db, email) {
  return db.prepare('DELETE FROM subscribers WHERE email = ?').run(String(email || '').trim().toLowerCase()).changes > 0;
}
// ---- The Weekly Rack mailing list (home addresses) ----
export function addMailAddress(db, a, campaign = null) {
  const key = [a.name, a.street, a.street2 || '', a.zip.slice(0, 5)].map(x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '')).join('|');
  db.prepare(`INSERT INTO mail_addresses (addr_key, name, street, street2, city, state, zip, email, campaign) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(addr_key) DO UPDATE SET name=excluded.name, street=excluded.street, street2=excluded.street2, city=excluded.city, state=excluded.state,
    zip=excluded.zip, email=COALESCE(excluded.email, mail_addresses.email)`)
    .run(key, a.name, a.street, a.street2 || null, a.city, a.state, a.zip, a.email || null, campaign || null);
}
export function listMailAddresses(db) {
  return db.prepare('SELECT id, name, street, street2, city, state, zip, email, created_at AS createdAt FROM mail_addresses ORDER BY id DESC').all();
}
export function removeMailAddress(db, id) {
  return db.prepare('DELETE FROM mail_addresses WHERE id = ?').run(Number(id)).changes > 0;
}
// ---- phone numbers (in-person sign-up page) ----
export function addPhone(db, { phone, email = null, name = null }, campaign = null) {
  db.prepare(`INSERT INTO phone_numbers (phone, email, name, campaign) VALUES (?,?,?,?)
    ON CONFLICT(phone) DO UPDATE SET email=COALESCE(excluded.email, phone_numbers.email), name=COALESCE(excluded.name, phone_numbers.name)`)
    .run(phone, email || null, name || null, campaign || null);
}
export function listPhones(db) {
  return db.prepare('SELECT id, phone, email, name, created_at AS createdAt FROM phone_numbers ORDER BY id DESC').all();
}
export function removePhone(db, id) {
  return db.prepare('DELETE FROM phone_numbers WHERE id = ?').run(Number(id)).changes > 0;
}
export function addSubscriber(db, email, campaign = null) {
  return db.prepare('INSERT OR IGNORE INTO subscribers (email, campaign) VALUES (?,?)').run(email, campaign || null).changes > 0;
}
// Mosconi Cup "Pick the winner": a visitor can change their pick until picks close.
export function addMosconiPick(db, visitor, team, score = null) {
  db.prepare(`INSERT INTO mosconi_picks (visitor, team, score) VALUES (?,?,?)
    ON CONFLICT(visitor) DO UPDATE SET team=excluded.team, score=excluded.score, created_at=datetime('now')`).run(visitor, team, score || null);
}
export function mosconiPickStats(db) {
  const rows = db.prepare('SELECT team, COUNT(*) n FROM mosconi_picks GROUP BY team').all();
  const by = Object.fromEntries(rows.map(r => [r.team, Number(r.n)]));
  const europe = by.europe || 0, usa = by.usa || 0;
  return { total: europe + usa, europe, usa };
}
// Mosconi Cup watch parties: halls submit, the owner approves (or hides) in the admin dashboard.
export function addWatchParty(db, { hall, city, state, days, link = null, email = null }) {
  return Number(db.prepare('INSERT INTO watch_parties (hall, city, state, days, link, email) VALUES (?,?,?,?,?,?)').run(hall, city, state, days, link || null, email || null).lastInsertRowid);
}
export function listWatchParties(db, status = null) {
  const cols = 'id, hall, city, state, days, link, email, status, created_at AS createdAt';
  return status ? db.prepare(`SELECT ${cols} FROM watch_parties WHERE status=? ORDER BY state, city, hall`).all(status)
    : db.prepare(`SELECT ${cols} FROM watch_parties ORDER BY id DESC`).all();
}
export function setWatchPartyStatus(db, id, status) {
  if (!['new', 'approved', 'hidden'].includes(status)) return false;
  return db.prepare('UPDATE watch_parties SET status=? WHERE id=?').run(status, Number(id)).changes > 0;
}
export function resolveItem(db, table, id) {
  if (!['claims', 'reports'].includes(table)) return false;
  return db.prepare(`UPDATE ${table} SET status='done' WHERE id=?`).run(id).changes > 0;
}

// ---- site visit counts (privacy-friendly: day + salted-hash visitor id, no IPs stored) ----
// Writes are batched by the caller (see trackVisit/flushPageviews in app.js) -- SQLite writes
// are synchronous and block Node's single event loop thread, so we never want one on the hot
// path of every page request. This bulk form is what the periodic flush actually calls.
export function recordPageview(db, day, visitor) {
  db.prepare('INSERT OR IGNORE INTO pageviews (day, visitor) VALUES (?,?)').run(day, visitor);
}
export function recordPageviewsBulk(db, entries) {
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare('INSERT OR IGNORE INTO pageviews (day, visitor) VALUES (?,?)');
    for (const [day, visitor] of entries) stmt.run(day, visitor);
  });
}
export function pageviewCounts(db, todayStr = todayIso()) {
  const one = (sql, ...a) => db.prepare(sql).get(...a).n;
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  return {
    daily: one('SELECT COUNT(*) n FROM pageviews WHERE day = ?', todayStr),
    weekly: one('SELECT COUNT(DISTINCT visitor) n FROM pageviews WHERE day >= ?', daysAgo(6)),
    monthly: one('SELECT COUNT(DISTINCT visitor) n FROM pageviews WHERE day >= ?', daysAgo(29)),
    total: one('SELECT COUNT(DISTINCT visitor) n FROM pageviews')
  };
}

// ---- page + traffic-source tracking (fed by the browser beacon at /api/track) ----
export function recordVisitGeoBulk(db, entries) {
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare('INSERT OR IGNORE INTO visit_geo (day, visitor, country, country_name, region, org, hosting) VALUES (?,?,?,?,?,?,?)');
    for (const [day, visitor, country, countryName, region, org, hosting] of entries) stmt.run(day, visitor, country, countryName, region, org ?? null, hosting == null ? null : hosting ? 1 : 0);
  });
}
// Where visitors are from, for the admin dashboard: countries and US states for today, 7 and 30 days.
export function visitGeoStats(db, { todayStr = todayIso() } = {}) {
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const ranges = { today: todayStr, week: daysAgo(6), month: daysAgo(29) };
  const group = (col, where) => {
    const out = new Map();
    for (const [k, from] of Object.entries(ranges)) {
      for (const r of db.prepare(`SELECT ${col} name, COUNT(*) n FROM visit_geo WHERE day >= ? AND hosting = 0 AND ${where} GROUP BY ${col}`).all(from)) {
        const row = out.get(r.name) || { name: r.name, today: 0, week: 0, month: 0 };
        row[k] = Number(r.n); out.set(r.name, row);
      }
    }
    return [...out.values()].sort((a, b) => b.month - a.month || b.week - a.week || String(a.name).localeCompare(String(b.name)));
  };
  const totals = {};
  for (const [k, from] of Object.entries(ranges)) {
    const located = Number(db.prepare(`SELECT COUNT(*) n FROM visit_geo WHERE day >= ? AND country IS NOT NULL AND hosting = 0`).get(from).n);
    const cloud = Number(db.prepare(`SELECT COUNT(*) n FROM visit_geo WHERE day >= ? AND hosting = 1`).get(from).n);
    const all = Number(db.prepare(`SELECT COUNT(*) n FROM (SELECT DISTINCT day, visitor FROM visits WHERE day >= ?)`).get(from).n);
    totals[k] = { located, cloud, visitors: all };
  }
  const first = db.prepare(`SELECT MIN(day) d FROM visit_geo WHERE hosting IS NOT NULL`).get().d || null;
  // Cloud/hosting networks seen in the last 30 days (the bots that were filtered out), for transparency.
  const cloudOrgs = db.prepare(`SELECT org, COUNT(*) n FROM visit_geo WHERE day >= ? AND hosting = 1 GROUP BY org ORDER BY n DESC LIMIT 8`).all(ranges.month).map(r => ({ org: r.org, count: Number(r.n) }));
  return { totals, cloudOrgs, countries: group('country_name', 'country IS NOT NULL').slice(0, 40), states: group('region', "country = 'US' AND region IS NOT NULL").slice(0, 60), since: first };
}
export function recordPageTimeBulk(db, entries) {
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare(`INSERT INTO page_time (day, visitor, page, ms, views, last_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(day, visitor, page) DO UPDATE SET ms = ms + excluded.ms, views = views + excluded.views, last_at = MAX(last_at, excluded.last_at)`);
    for (const e of entries) stmt.run(e.day, e.visitor, e.page, e.ms, e.views, e.last);
  });
}
// How long people stay, for the admin dashboard.
export function engagementStats(db, { todayStr = todayIso() } = {}) {
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const ranges = { today: todayStr, week: daysAgo(6), month: daysAgo(29) };
  const out = {};
  for (const [k, from] of Object.entries(ranges)) {
    const r = db.prepare(`SELECT COUNT(*) visitors, COALESCE(SUM(ms), 0) ms, COALESCE(SUM(views), 0) views, COALESCE(SUM(views >= 2), 0) multi
      FROM (SELECT day, visitor, SUM(ms) ms, SUM(views) views FROM page_time WHERE day >= ? GROUP BY day, visitor)`).get(from);
    const v = Number(r.visitors);
    out[k] = { visitors: v, avgSeconds: v ? Math.round(Number(r.ms) / v / 1000) : 0, pagesPerVisit: v ? Math.round(Number(r.views) / v * 10) / 10 : 0, morePagesPct: v ? Math.round(Number(r.multi) * 100 / v) : 0 };
  }
  const from = ranges.month;
  // Pages people stay on longest (at least 5 visitors), and the pages they most often leave from.
  const pages = db.prepare(`SELECT page, COUNT(*) visitors, SUM(ms) ms FROM page_time WHERE day >= ? GROUP BY page HAVING COUNT(*) >= 5 ORDER BY SUM(ms) * 1.0 / COUNT(*) DESC LIMIT 12`).all(from)
    .map(r => ({ page: r.page, visitors: Number(r.visitors), avgSeconds: Math.round(Number(r.ms) / Number(r.visitors) / 1000) }));
  const exits = db.prepare(`WITH last AS (SELECT p.day, p.visitor, p.page FROM page_time p JOIN (SELECT day, visitor, MAX(last_at) m FROM page_time WHERE day >= ? GROUP BY day, visitor) x
      ON x.day = p.day AND x.visitor = p.visitor AND x.m = p.last_at)
    SELECT l.page, COUNT(*) exits, (SELECT COUNT(*) FROM page_time q WHERE q.page = l.page AND q.day >= ?) visitors FROM last l GROUP BY l.page HAVING visitors >= 5 ORDER BY exits DESC LIMIT 12`).all(from, from)
    .map(r => ({ page: r.page, exits: Number(r.exits), visitors: Number(r.visitors), exitPct: Math.round(Number(r.exits) * 100 / Number(r.visitors)) }));
  const since = db.prepare(`SELECT MIN(day) d FROM page_time`).get().d || null;
  return { ...out, pages, exits, since };
}
export function recordVisitsBulk(db, entries) {
  if (!entries.length) return;
  tx(db, () => {
    // The first source of the day stays; repeat views of the same page add to its view count.
    const stmt = db.prepare('INSERT INTO visits (day, visitor, page, source, views) VALUES (?,?,?,?,?) ON CONFLICT (day, visitor, page) DO UPDATE SET views = views + excluded.views');
    for (const [day, visitor, page, source, views = 1] of entries) stmt.run(day, visitor, page, source, views);
  });
}
export function recordCampaignsBulk(db, entries) {
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare('INSERT OR IGNORE INTO campaign_visits (day, visitor, campaign, source) VALUES (?,?,?,?)');
    for (const [day, visitor, campaign, source] of entries) stmt.run(day, visitor, campaign, source);
  });
}
// The most recent campaign this (daily, hashed) visitor arrived with today, or null.
export function recordSponsorClick(db, { day, visitor, sponsor, page }) {
  db.prepare(`INSERT INTO sponsor_clicks (day, visitor, sponsor, page) VALUES (?,?,?,?)
    ON CONFLICT(day, visitor, sponsor, page) DO UPDATE SET clicks = clicks + 1`).run(day, visitor, sponsor, page);
}
// Sponsor ad clicks for the admin dashboard: per sponsor, people who clicked (one per day each) and total clicks,
// today / last 7 days / last N days, clicks per day, and the pages people clicked from.
// Our own banners (counted through /go/ like sponsors) are reported on their own, not with the sponsors.
const OWN_BANNERS = ['shotline', 'shotline-signup', 'shotline-share', 'shotline-share-visit', 'newsletter-biz', 'email-results', 'live-now'];
export function sponsorClickStats(db, { days = 30, dailyDays = 14, todayStr = todayIso() } = {}) {
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const since = daysAgo(days - 1), week = daysAgo(6), dailySince = daysAgo(dailyDays - 1);
  const sum = (sponsor, from) => {
    const r = db.prepare(`SELECT COUNT(DISTINCT day || '|' || visitor) people, COALESCE(SUM(clicks), 0) clicks FROM sponsor_clicks WHERE sponsor = ? AND day >= ?`).get(sponsor, from);
    return { people: Number(r.people), clicks: Number(r.clicks) };
  };
  const sponsors = db.prepare(`SELECT DISTINCT sponsor FROM sponsor_clicks WHERE sponsor NOT IN (${OWN_BANNERS.map(() => '?').join(',')})`).all(...OWN_BANNERS).map(r => r.sponsor);
  const allTime = s => { const r = db.prepare(`SELECT COUNT(DISTINCT day || '|' || visitor) people, COALESCE(SUM(clicks), 0) clicks, MIN(day) first FROM sponsor_clicks WHERE sponsor = ?`).get(s); return { people: Number(r.people), clicks: Number(r.clicks), since: r.first }; };
  const visitors = Number(db.prepare(`SELECT COUNT(*) n FROM (SELECT DISTINCT day, visitor FROM visits WHERE day >= ?)`).get(since).n);
  return {
    days, dailyDays, visitors,
    sponsors: sponsors.map(s => {
      const byDay = new Map(db.prepare(`SELECT day, COUNT(DISTINCT visitor) people, SUM(clicks) clicks FROM sponsor_clicks WHERE sponsor = ? AND day >= ? GROUP BY day`).all(s, dailySince).map(r => [r.day, { people: Number(r.people), clicks: Number(r.clicks) }]));
      const daily = [];
      for (let i = dailyDays - 1; i >= 0; i--) { const d = daysAgo(i); daily.push({ day: d, ...(byDay.get(d) || { people: 0, clicks: 0 }) }); }
      const pages = db.prepare(`SELECT page, COUNT(DISTINCT day || '|' || visitor) people, SUM(clicks) clicks FROM sponsor_clicks WHERE sponsor = ? AND day >= ? GROUP BY page ORDER BY people DESC, clicks DESC LIMIT 15`).all(s, since)
        .map(r => ({ page: r.page, people: Number(r.people), clicks: Number(r.clicks) }));
      return { sponsor: s, today: sum(s, todayStr), week: sum(s, week), period: sum(s, since), allTime: allTime(s), daily, pages };
    })
  };
}

// Shot Line invite list. Returns true if the email is new to the list.
export function addShotLineInvite(db, { email, spot, visitor, day }) {
  return db.prepare('INSERT OR IGNORE INTO shotline_invites (email, spot, visitor, day) VALUES (?,?,?,?)').run(email, spot || null, visitor || null, day).changes > 0;
}
export function removeShotLineInvite(db, email) {
  return db.prepare('DELETE FROM shotline_invites WHERE email = ?').run(email).changes > 0;
}
// Shot Line for the admin dashboard: banner clicks (people per day), invite page visitors, and sign-ups.
export function shotLineStats(db, { todayStr = todayIso() } = {}) {
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const ranges = { today: todayStr, week: daysAgo(6), month: daysAgo(29), allTime: '0000-00-00' };
  // kind 'shotline' = the banner, 'shotline-signup' = a sign-up link or button. A person is one visitor on one day,
  // so "clicked more than once" means the same person clicked it again that day.
  const counts = (kind, from) => {
    const r = db.prepare(`SELECT COUNT(*) people, COALESCE(SUM(n), 0) clicks, COALESCE(SUM(n = 1), 0) once, COALESCE(SUM(n = 2), 0) twice, COALESCE(SUM(n >= 3), 0) more, COALESCE(MAX(n), 0) top
      FROM (SELECT day, visitor, SUM(clicks) n FROM sponsor_clicks WHERE sponsor = ? AND day >= ? GROUP BY day, visitor)`).get(kind, from);
    return { people: Number(r.people), clicks: Number(r.clicks), once: Number(r.once), twice: Number(r.twice), threePlus: Number(r.more), repeat: Number(r.twice) + Number(r.more), most: Number(r.top) };
  };
  const clicks = from => counts('shotline', from);
  const views = from => Number(db.prepare(`SELECT COUNT(*) n FROM visits WHERE page = 'shot-line' AND day >= ?`).get(from).n);
  const signups = from => Number(db.prepare(`SELECT COUNT(*) n FROM shotline_invites WHERE day >= ?`).get(from).n);
  const out = {};
  for (const [k, from] of Object.entries(ranges)) {
    const bn = clicks(from), su = counts('shotline-signup', from);
    out[k] = { bannerPeople: bn.people, bannerClicks: bn.clicks, bannerRepeat: bn, signupClickPeople: su.people, signupClicks: su.clicks, signupRepeat: su, pageVisitors: views(from), signups: signups(from) };
  }
  const daily = [];
  for (let i = 13; i >= 0; i--) { const d = daysAgo(i); daily.push({ day: d, bannerPeople: clicks(d).people - (i ? clicks(daysAgo(i - 1)).people : 0), signupClickPeople: counts('shotline-signup', d).people - (i ? counts('shotline-signup', daysAgo(i - 1)).people : 0), signups: signups(d) - (i ? signups(daysAgo(i - 1)) : 0) }); }
  const bySpot = db.prepare(`SELECT COALESCE(spot, 'other') spot, COUNT(*) n FROM shotline_invites GROUP BY spot ORDER BY n DESC`).all().map(r => ({ spot: r.spot, count: Number(r.n) }));
  // People who clicked the banner and then signed up (same visitor, same day).
  const fromBanner = Number(db.prepare(`SELECT COUNT(*) n FROM shotline_invites i WHERE EXISTS (SELECT 1 FROM sponsor_clicks c WHERE c.sponsor = 'shotline' AND c.visitor = i.visitor AND c.day = i.day)`).get().n);
  const first = db.prepare(`SELECT MIN(day) d FROM sponsor_clicks WHERE sponsor = 'shotline'`).get().d;
  const list = db.prepare(`SELECT email, spot, created_at FROM shotline_invites ORDER BY created_at DESC`).all().map(r => ({ email: r.email, spot: r.spot, createdAt: r.created_at }));
  // Shares: how many times the Share button was used and how (stored in the page column as /share:<how>),
  // and how many people opened a shared link.
  const shareBy = db.prepare(`SELECT page, SUM(clicks) n FROM sponsor_clicks WHERE sponsor = 'shotline-share' GROUP BY page ORDER BY n DESC`).all()
    .map(r => ({ method: String(r.page).replace(/^\/share:/, ''), count: Number(r.n) }));
  const shares = {};
  for (const [k, from] of Object.entries(ranges)) { const a = counts('shotline-share', from), v = counts('shotline-share-visit', from); shares[k] = { people: a.people, shares: a.clicks, visits: v.people }; }
  // "Email us to be in The Weekly Rack" clicks from businesses (home page box).
  const newsletterBiz = {};
  for (const [k, from] of Object.entries(ranges)) { const c = counts('newsletter-biz', from); newsletterBiz[k] = { people: c.people, clicks: c.clicks }; }
  // Clicks on results links in the daily email (every link counts as one click; see /r/ in src/app.js).
  const emailResults = {};
  for (const [k, from] of Object.entries(ranges)) { const c = counts('email-results', from); emailResults[k] = { people: c.people, clicks: c.clicks }; }
  const liveNow = {};
  for (const [k, from] of Object.entries(ranges)) { const c = counts('live-now', from); liveNow[k] = { people: c.people, clicks: c.clicks }; }
  return { ...out, daily, bySpot, fromBanner, countingSince: first || null, list, shares, shareBy, newsletterBiz, emailResults, liveNow };
}

export function campaignForVisitor(db, day, visitor) {
  return db.prepare('SELECT campaign FROM campaign_visits WHERE day = ? AND visitor = ? ORDER BY rowid DESC LIMIT 1').get(day, visitor)?.campaign || null;
}
export function recordArticleViewsBulk(db, entries) {
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare('INSERT OR IGNORE INTO article_views (day, visitor, slug) VALUES (?,?,?)');
    for (const [day, visitor, slug] of entries) stmt.run(day, visitor, slug);
  });
}
// Articles with the most distinct readers over the last `days` days (today included), most read first.
export function topArticles(db, { days = 7, limit = 10, todayStr = todayIso() } = {}) {
  const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (days - 1));
  return db.prepare('SELECT slug, COUNT(*) readers FROM article_views WHERE day >= ? GROUP BY slug ORDER BY readers DESC, slug LIMIT ?')
    .all(d.toISOString().slice(0, 10), limit).map(r => ({ slug: r.slug, readers: Number(r.readers) }));
}
export function recordBotHits(db, entries) {   // [[day, bot, hits], ...]
  const stmt = db.prepare('INSERT INTO bot_hits (day, bot, hits) VALUES (?,?,?) ON CONFLICT(day, bot) DO UPDATE SET hits = hits + excluded.hits');
  for (const [day, bot, n] of entries) stmt.run(day, bot, n);
}
// "Direct / Unknown" visitors split up: bots on cloud/data-center networks, browsers that never ran our page
// script (almost always bots), and real people who arrived with no referrer (typed it, bookmark, an app or text
// message that hides where the link was). Plus the bots that say what they are, which are never counted as visitors.
export function unknownBreakdown(db, since) {
  // Tracing needs both page-script data (page_time) and network data (visit_geo.hosting), so only days from when both exist are split.
  const pt = db.prepare('SELECT MIN(day) d FROM page_time').get().d, gh = db.prepare('SELECT MIN(day) d FROM visit_geo WHERE hosting IS NOT NULL').get().d;
  const from = [since, pt || since, gh || since].sort().pop();
  const untraced = Number(db.prepare(`SELECT COUNT(*) n FROM visits v JOIN (SELECT day, visitor, MIN(rowid) r FROM visits WHERE day >= ? AND day < ? GROUP BY day, visitor) f ON v.rowid = f.r WHERE v.source = 'Direct / Unknown'`).get(since, from).n);
  const window0 = since; since = from;
  const first = `SELECT v.day, v.visitor, v.page FROM visits v JOIN (SELECT day, visitor, MIN(rowid) r FROM visits WHERE day >= ? GROUP BY day, visitor) f ON v.rowid = f.r WHERE v.source = 'Direct / Unknown'`;
  const base = `SELECT u.page, g.hosting, g.org, (SELECT 1 FROM page_time pt WHERE pt.day = u.day AND pt.visitor = u.visitor LIMIT 1) js FROM (${first}) u LEFT JOIN visit_geo g ON g.day = u.day AND g.visitor = u.visitor`;
  const rows = db.prepare(`SELECT CASE WHEN hosting = 1 THEN 'cloud' WHEN js IS NULL THEN 'nojs' ELSE 'real' END grp, COUNT(*) n FROM (${base}) GROUP BY grp`).all(since);
  const n = Object.fromEntries(rows.map(r => [r.grp, Number(r.n)]));
  const top = (where, col) => db.prepare(`SELECT ${col} name, COUNT(*) n FROM (${base}) WHERE ${where} GROUP BY ${col} ORDER BY n DESC LIMIT 8`).all(since).map(r => ({ name: r.name || '(unknown)', count: Number(r.n) }));
  return {
    from, untraced, total: (n.cloud || 0) + (n.nojs || 0) + (n.real || 0), cloud: n.cloud || 0, nojs: n.nojs || 0, real: n.real || 0,
    cloudOrgs: top('hosting = 1', 'org'), nojsPages: top('COALESCE(hosting, 0) = 0 AND js IS NULL', 'page'), realPages: top('COALESCE(hosting, 0) = 0 AND js IS NOT NULL', 'page'),
    botsSince: db.prepare('SELECT MIN(day) d FROM bot_hits').get().d || null,
    bots: db.prepare('SELECT bot, SUM(hits) hits FROM bot_hits WHERE day >= ? GROUP BY bot ORDER BY hits DESC LIMIT 30').all(window0).map(r => ({ bot: r.bot, hits: Number(r.hits) }))
  };
}
// Real-people views of the Tournament Results page (bots and data-center networks left out), today / 7 / 30 days / all time,
// plus clicks on the results links in the daily email.
export function recordSiteSearches(db, entries) {   // [[day, q, searches, results], ...]
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare('INSERT INTO site_searches (day, q, searches, results) VALUES (?,?,?,?) ON CONFLICT (day, q) DO UPDATE SET searches = searches + excluded.searches, results = excluded.results');
    for (const [day, q, n, results] of entries) stmt.run(day, q, n, results);
  });
}
// What people search for on the site (last 30 days), and the searches that found nothing.
export function siteSearchStats(db, todayStr = todayIso()) {
  const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 29); const from = d.toISOString().slice(0, 10);
  const rows = db.prepare(`SELECT q, SUM(searches) n, MAX(day) last, (SELECT results FROM site_searches s2 WHERE s2.q = s.q ORDER BY day DESC LIMIT 1) results
    FROM site_searches s WHERE day >= ? GROUP BY q ORDER BY n DESC, last DESC LIMIT 60`).all(from).map(r => ({ q: r.q, searches: Number(r.n), results: Number(r.results), last: r.last }));
  const total = Number(db.prepare('SELECT COALESCE(SUM(searches), 0) n FROM site_searches WHERE day >= ?').get(from).n);
  const since = db.prepare('SELECT MIN(day) d FROM site_searches').get().d || null;
  return { total, top: rows, none: rows.filter(r => !r.results), since };
}
// Search words only (no visitor info) for the weekly "what to improve" review. Anything that looks like an email or
// phone number is left out.
export function siteSearchInsights(db, days = 7, todayStr = todayIso()) {
  const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (Math.min(90, Math.max(1, days)) - 1)); const from = d.toISOString().slice(0, 10);
  const ok = q => q && q.length <= 60 && !/@|\d{7,}|\d{3}[\s.-]\d{3}[\s.-]\d{4}/.test(q);
  const rows = db.prepare(`SELECT q, SUM(searches) n, COUNT(DISTINCT day) days, (SELECT results FROM site_searches s2 WHERE s2.q = s.q ORDER BY day DESC LIMIT 1) results
    FROM site_searches s WHERE day >= ? GROUP BY q ORDER BY n DESC LIMIT 400`).all(from).filter(r => ok(r.q))
    .map(r => ({ q: r.q, searches: Number(r.n), days: Number(r.days), results: Number(r.results) }));
  const total = Number(db.prepare('SELECT COALESCE(SUM(searches), 0) n FROM site_searches WHERE day >= ?').get(from).n);
  const byDay = new Map(db.prepare('SELECT day, SUM(searches) n FROM site_searches WHERE day >= ? GROUP BY day').all(from).map(r => [r.day, Number(r.n)]));
  const daily = []; for (let x = new Date(from + 'T00:00:00Z'); x.toISOString().slice(0, 10) <= todayStr; x.setUTCDate(x.getUTCDate() + 1)) { const k = x.toISOString().slice(0, 10); daily.push({ day: k, searches: byDay.get(k) || 0 }); }
  const since = db.prepare('SELECT MIN(day) d FROM site_searches').get().d || null;
  return { from, to: todayStr, total, distinct: rows.length, since, daily, top: rows.slice(0, 150), noResults: rows.filter(r => !r.results).slice(0, 100) };
}
export function recordResultsStates(db, entries) {   // [[day, visitor, state, views], ...]
  if (!entries.length) return;
  tx(db, () => {
    const stmt = db.prepare('INSERT INTO results_state_views (day, visitor, state, views) VALUES (?,?,?,?) ON CONFLICT (day, visitor, state) DO UPDATE SET views = views + excluded.views');
    for (const [day, visitor, state, views] of entries) stmt.run(day, visitor, state, views);
  });
}
export function resultsPageStats(db, todayStr = todayIso()) {
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const pt = db.prepare('SELECT MIN(day) d FROM page_time').get().d, gh = db.prepare('SELECT MIN(day) d FROM visit_geo WHERE hosting IS NOT NULL').get().d;
  const traced = [pt || '9999', gh || '9999'].sort().pop();
  const q = db.prepare(`SELECT COUNT(DISTINCT v.day || '|' || v.visitor) people, COALESCE(SUM(v.views), 0) views FROM visits v
    LEFT JOIN visit_geo g ON g.day = v.day AND g.visitor = v.visitor
    WHERE v.page IN ('tournament-results', 'results') AND v.day >= ?
      AND (v.day < ? OR (COALESCE(g.hosting, 0) = 0 AND EXISTS (SELECT 1 FROM page_time p WHERE p.day = v.day AND p.visitor = v.visitor)))`);
  const em = db.prepare(`SELECT COUNT(*) people, COALESCE(SUM(clicks), 0) clicks FROM sponsor_clicks WHERE sponsor = 'email-results' AND day >= ?`);
  const row = from => { const r = q.get(from, traced), e = em.get(from); return { people: Number(r.people), views: Number(r.views), emailPeople: Number(e.people), emailClicks: Number(e.clicks) }; };
  const first = db.prepare(`SELECT MIN(day) d FROM visits WHERE page IN ('tournament-results', 'results')`).get().d || null;
  // Which state's results people pick on the page, and which state those people are in (from their connection). Cloud networks left out.
  const picks = db.prepare(`SELECT r.state, SUM(CASE WHEN r.day = ? THEN 1 ELSE 0 END) today, SUM(CASE WHEN r.day >= ? THEN 1 ELSE 0 END) week, COUNT(*) month, SUM(r.views) views
    FROM results_state_views r LEFT JOIN visit_geo g ON g.day = r.day AND g.visitor = r.visitor
    WHERE r.day >= ? AND COALESCE(g.hosting, 0) = 0 GROUP BY r.state ORDER BY month DESC, views DESC`).all(todayStr, daysAgo(6), daysAgo(29))
    .map(r => ({ state: r.state, today: Number(r.today), week: Number(r.week), month: Number(r.month), views: Number(r.views) }));
  const homes = db.prepare(`SELECT CASE WHEN g.country = 'US' THEN COALESCE(g.region, 'US (state unknown)') ELSE COALESCE(g.country_name, 'Unknown') END home,
      SUM(CASE WHEN x.day = ? THEN 1 ELSE 0 END) today, SUM(CASE WHEN x.day >= ? THEN 1 ELSE 0 END) week, COUNT(*) month
    FROM (SELECT DISTINCT day, visitor FROM visits WHERE page IN ('tournament-results', 'results') AND day >= ?) x
    JOIN visit_geo g ON g.day = x.day AND g.visitor = x.visitor
    WHERE g.hosting = 0 AND (x.day < ? OR EXISTS (SELECT 1 FROM page_time p WHERE p.day = x.day AND p.visitor = x.visitor))
    GROUP BY home ORDER BY month DESC LIMIT 60`).all(todayStr, daysAgo(6), daysAgo(29), traced)
    .map(r => ({ home: r.home, today: Number(r.today), week: Number(r.week), month: Number(r.month) }));
  const picksSince = db.prepare('SELECT MIN(day) d FROM results_state_views').get().d || null;
  return { today: row(todayStr), week: row(daysAgo(6)), month: row(daysAgo(29)), all: row('0000'), since: first, picks, homes, picksSince };
}
export function visitBreakdown(db, { days = 30, dailyDays = 14, todayStr = todayIso() } = {}) {
  const daysAgo = n => { const d = new Date(todayStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const since = daysAgo(days - 1), dailySince = daysAgo(dailyDays - 1);
  // A visitor's source is the one on their first recorded page that day, so a person who
  // arrives from Google and clicks around five pages counts once for Google, not five times.
  // Every visitor-day is sorted into: a real person, a data-center bot (cloud network), or a no-script bot
  // (loaded pages but never ran the page script every real browser runs). Days before that data existed count as people.
  const pt = db.prepare('SELECT MIN(day) d FROM page_time').get().d, gh = db.prepare('SELECT MIN(day) d FROM visit_geo WHERE hosting IS NOT NULL').get().d;
  const traced = [pt || '9999', gh || '9999'].sort().pop();
  db.exec('DROP TABLE IF EXISTS temp.vk');
  db.prepare(`CREATE TEMP TABLE vk AS SELECT f.day, f.visitor, f.views, v.source,
      CASE WHEN f.day < ? THEN 'person' WHEN g.hosting = 1 THEN 'cloud'
        WHEN EXISTS (SELECT 1 FROM page_time p WHERE p.day = f.day AND p.visitor = f.visitor) THEN 'person' ELSE 'nojs' END kind
    FROM (SELECT day, visitor, MIN(rowid) r, SUM(views) views FROM visits WHERE day >= ? GROUP BY day, visitor) f
    JOIN visits v ON v.rowid = f.r LEFT JOIN visit_geo g ON g.day = f.day AND g.visitor = f.visitor`).run(traced, since);
  const sources = db.prepare(`SELECT source, COUNT(*) visitors, SUM(views) views FROM vk WHERE kind = 'person' GROUP BY source ORDER BY visitors DESC LIMIT 25`).all();
  const kinds = Object.fromEntries(db.prepare(`SELECT kind, COUNT(*) visitors, SUM(views) views FROM vk GROUP BY kind`).all().map(r => [r.kind, { visitors: Number(r.visitors), views: Number(r.views) }]));
  const pages = db.prepare(`SELECT v.page, SUM(v.views) views, COUNT(*) people FROM visits v JOIN vk ON vk.day = v.day AND vk.visitor = v.visitor AND vk.kind = 'person' WHERE v.day >= ? GROUP BY v.page ORDER BY views DESC LIMIT 25`).all(since);
  const dailyRows = db.prepare(`SELECT day, COUNT(*) visitors, SUM(views) views FROM vk WHERE kind = 'person' AND day >= ? GROUP BY day`).all(dailySince);
  const byDay = new Map(dailyRows.map(r => [r.day, r]));
  const daily = [];
  for (let i = dailyDays - 1; i >= 0; i--) { const d = daysAgo(i), r = byDay.get(d); daily.push({ day: d, visitors: r ? Number(r.visitors) : 0, views: r ? Number(r.views) : 0 }); }
  const botViews = db.prepare('SELECT bot, SUM(hits) hits FROM bot_hits WHERE day >= ? GROUP BY bot ORDER BY hits DESC').all(since).map(r => ({ bot: r.bot, hits: Number(r.hits) }));
  db.exec('DROP TABLE IF EXISTS temp.vk');
  const zero = { visitors: 0, views: 0 };
  const people = kinds.person || zero, visitors = people.visitors;
  const bots = { cloud: kinds.cloud || zero, nojs: kinds.nojs || zero, named: botViews.reduce((a, b) => a + b.hits, 0), ours: (botViews.find(b => b.bot === 'Our own site checks') || { hits: 0 }).hits };
  // New email signups per day (UTC dates, as stored) and the current list size.
  const subRows = db.prepare(`SELECT substr(created_at, 1, 10) day, COUNT(*) n FROM subscribers WHERE created_at >= ? AND campaign IS NOT 'in-person' GROUP BY day`).all(dailySince);
  const subByDay = new Map(subRows.map(r => [r.day, Number(r.n)]));
  const signups = [];
  for (let i = dailyDays - 1; i >= 0; i--) { const d = daysAgo(i); signups.push({ day: d, signups: subByDay.get(d) || 0 }); }
  const subscribers = Number(db.prepare("SELECT COUNT(*) n FROM subscribers WHERE campaign IS NOT 'in-person'").get().n);
  const inPerson = Number(db.prepare("SELECT COUNT(*) n FROM subscribers WHERE campaign = 'in-person'").get().n);
  // Visitors and email signups per utm_campaign (e.g. mosconi2026 vs bio), with the sources each came from.
  const campRows = db.prepare(`SELECT campaign, COUNT(DISTINCT day || '|' || visitor) visitors, GROUP_CONCAT(DISTINCT source) sources FROM campaign_visits WHERE day >= ? GROUP BY campaign`).all(since);
  const campSubs = new Map(db.prepare(`SELECT campaign, COUNT(*) n FROM subscribers WHERE campaign IS NOT NULL AND campaign != 'in-person' AND created_at >= ? GROUP BY campaign`).all(since).map(r => [r.campaign, Number(r.n)]));
  const campaigns = campRows.map(r => ({ campaign: r.campaign, visitors: Number(r.visitors), signups: campSubs.get(r.campaign) || 0, sources: String(r.sources || '').split(',').filter(Boolean).sort().join(', ') }));
  for (const [campaign, n] of campSubs) if (!campaigns.some(c => c.campaign === campaign)) campaigns.push({ campaign, visitors: 0, signups: n, sources: '' });
  campaigns.sort((a, b) => b.visitors - a.visitors || b.signups - a.signups || a.campaign.localeCompare(b.campaign));
  return {
    days, visitors: Number(visitors), signups, subscribers, inPerson, campaigns: campaigns.slice(0, 25),
    people, bots, traced,
    sources: sources.map(r => ({ source: r.source, visitors: Number(r.visitors), views: Number(r.views) })),
    unknown: unknownBreakdown(db, since),
    pages: pages.map(r => ({ page: r.page, views: Number(r.views), people: Number(r.people) })),
    daily
  };
}

// Distinct city/state pairs that actually have a venue on file, so the city dropdown
// can include real places even before they have a tournament -- see places.js for the rest.
export function venueCities(db) {
  return db.prepare(`SELECT DISTINCT city, state FROM venues WHERE city IS NOT NULL AND city <> '' AND state IS NOT NULL AND state <> ''`).all();
}

// "I'm going" on tournament pages: one row per (tournament, anonymous voter key).
export const goingCount = (db, id) => db.prepare('SELECT COUNT(*) n FROM going WHERE tournament_id=?').get(id).n;
export const goingMine = (db, id, key) => !!(key && db.prepare('SELECT 1 FROM going WHERE tournament_id=? AND voter=?').get(id, key));
export function setGoing(db, id, key, on) {
  if (on) db.prepare('INSERT OR IGNORE INTO going (tournament_id, voter) VALUES (?,?)').run(id, key);
  else db.prepare('DELETE FROM going WHERE tournament_id=? AND voter=?').run(id, key);
  return goingCount(db, id);
}
// Featured listings: active while `until` (YYYY-MM-DD) is today or later.
export const featuredIds = db => new Set(db.prepare('SELECT tournament_id id FROM promotions WHERE until >= ?').all(todayIso()).map(r => r.id));
export const setPromotion = (db, id, until, note) => db.prepare('INSERT INTO promotions (tournament_id, until, note) VALUES (?, ?, ?) ON CONFLICT(tournament_id) DO UPDATE SET until = excluded.until, note = excluded.note').run(id, until, note || null);
export const removePromotion = (db, id) => db.prepare('DELETE FROM promotions WHERE tournament_id = ?').run(id);
export const listPromotions = db => db.prepare(`SELECT p.tournament_id id, p.until, p.note, p.created_at createdAt, t.name, t.date, v.name venue, v.city, v.state FROM promotions p
  LEFT JOIN tournaments t ON t.id = p.tournament_id LEFT JOIN venues v ON v.id = t.venue_id ORDER BY p.until DESC LIMIT 100`).all();
export const goingCounts = db => new Map(db.prepare('SELECT tournament_id id, COUNT(*) n FROM going GROUP BY tournament_id').all().map(r => [r.id, r.n]));
export const goingTop = (db, limit = 15) => db.prepare(`SELECT g.tournament_id id, COUNT(*) n, t.name, t.date, v.name venue, v.city, v.state FROM going g JOIN tournaments t ON t.id = g.tournament_id JOIN venues v ON v.id = t.venue_id
  WHERE t.date >= ? GROUP BY g.tournament_id ORDER BY n DESC, t.date LIMIT ?`).all(todayIso(), limit);
