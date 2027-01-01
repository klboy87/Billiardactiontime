// Search the website (/site-search?q=...): like a search engine for this site only.
// Two kinds of things are searched:
//  - pages (guides, blog posts, quizzes, tools, trick shots, gear, hubs): the server reads its own pages every few
//    hours (user agent "BATSiteIndex", counted with the bots, never as visitors) and keeps their title,
//    description and text in memory;
//  - live data, read fresh: upcoming tournaments, pool halls, states and cities, and tournament results
//    (including every player's name).
// Every word has to match somewhere (title, description or text); titles count the most.
import { STATE_NAMES } from './normalize.js';
import * as SEO from './seo.js';
import * as TR from './tresults.js';
import { todayIso } from './db.js';

export const PATH = '/site-search';
export const INDEX_UA = 'Mozilla/5.0 (compatible; BATSiteIndex/1.0; site search)';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = s => ' ' + String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'is', 'are', 'with', 'by', 'my', 'me', 'i', 'it', 'do', 'does', 'what', 'how', 'where', 'when', 'who', 'can', 'you', 'your']);
const NUM = { eight: '8', nine: '9', ten: '10', seven: '7', six: '6' };
// Query words: lowercase, no punctuation, common words dropped, "eight" = "8", plurals match singulars (prefix match).
export function terms(q) {
  const out = [];
  for (let w of norm(q).trim().split(' ')) {
    if (!w || STOP.has(w)) continue;
    w = NUM[w] || w;
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (!out.includes(w)) out.push(w);
  }
  return out.slice(0, 8);
}
const has = (text, t) => text.includes(' ' + t);            // word-start match: "tourn" finds "tournaments"

// Score one document against the query words; 0 when any word is missing.
const whole = (text, t) => text.includes(' ' + t + ' ') || text.includes(' ' + t + 's ');
function score(doc, ts, phrase, full) {
  let s = 0;
  for (const t of ts) {
    let w = 0;
    if (has(doc.nt, t)) w += whole(doc.nt, t) ? 14 : 8;          // the exact word in the title counts most
    if (doc.nd && has(doc.nd, t)) w += whole(doc.nd, t) ? 4 : 2;
    if (doc.nx && has(doc.nx, t)) { w += 1; let i = -1, n = 0; while (n < 3 && (i = doc.nx.indexOf(' ' + t, i + 1)) >= 0) n++; w += n * 0.3; }
    if (!w) return 0;
    s += w;
  }
  if (full && doc.nt.includes(full)) s += 20;                     // the whole search, as typed, in the title ("how to break")
  else if (phrase && ts.length > 1) { if (doc.nt.includes(phrase)) s += 15; else if ((doc.nd || '').includes(phrase) || (doc.nx || '').includes(phrase)) s += 5; }
  return s + (doc.boost || 0);
}
// List pages (they mention everything) rank below the page they point to.
const HUBS = new Set(['/guides/', '/blog/', '/tools/', '/trick-shots/', '/quizzes/', '/gear/', '/learn-pool/', '/tournaments/', '/pool-halls/', '/new/', '/tonight/', '/this-weekend/', '/big-tournaments/']);

// ---------- pages: read from the site itself ----------
let pages = [];   // [{ url, title, desc, text, nt, nd, nx }]
let builtAt = null;
const decode = s => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;|&#x27;|&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
export function pageFromHtml(url, html) {
  const title = decode((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/\s*\|\s*Billiard Action Time\s*$/i, '').trim();
  const desc = decode((html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '').trim();
  if (/<meta name="robots" content="noindex/i.test(html) || !title) return null;
  let main = (html.match(/<main[^>]*>([\s\S]*?)<\/main>/i) || [])[1] || '';
  main = main.split(/<section data-near-me|<section class="card seo-cta"/)[0];
  const text = decode(main.replace(/<(script|style|nav|svg|form)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 30000);
  return { kind: 'page', url, title, desc, text, nt: norm(title), nd: norm(desc), nx: norm(text), boost: HUBS.has(url) ? -8 : 0 };
}
// App pages (drawn in the browser, so there is no server text to read).
const APP_PAGES = [
  ['/search', 'Find Tournaments', 'Search pool tournaments by city, pool room, game or date.'],
  ['/calendar', 'Tournament Calendar', 'Every upcoming pool tournament on a calendar.'],
  ['/near', 'Tournaments Near Me', 'Pool tournaments close to where you are.'],
  ['/tournament-results', 'Tournament Results', 'Winners and payouts from pool tournaments around the country, by month and state.'],
  ['/tournament-results/new', 'Post Tournament Results', 'Send in the winners and payouts of a tournament you ran or played.'],
  ['/post', 'Post a Tournament', 'List your pool tournament free.'],
  ['/alerts', 'Tournament Alerts', 'Get an email when new tournaments are posted near you.'],
  ['/venues', 'Venues', 'Pool rooms and bars that hold tournaments.'],
  ['/games', 'Browse by Game', '8-Ball, 9-Ball, 10-Ball, One Pocket, Banks and more.'],
  ['/results', 'Past Tournaments', 'An archive of tournaments that already happened.'],
  ['/matches', 'Match Finder', 'Find someone to play: post a match and get challenged.'],
  ['/auctions', 'Calcutta Auctions', 'Run a live Calcutta auction for your tournament.'],
  ['/money', 'Money Matches', 'Money matches and action between players.'],
  ['/scan', 'Flyer Scanner', 'Snap a tournament flyer and post it in seconds.'],
  ['/newsletter', 'Newsletter', 'The weekly email with tournaments, streams and results.']
].map(([url, title, desc]) => ({ kind: 'page', url, title, desc, text: '', nt: norm(title), nd: norm(desc), nx: '' }));

// Read every page in the list from our own server, one at a time, gently.
export async function buildPages(fetchFn, base, paths, { pauseMs = 150, log = () => {} } = {}) {
  const out = [];
  for (const p of [...new Set(paths)]) {
    try {
      const r = await fetchFn(base + p, { headers: { 'User-Agent': INDEX_UA }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      if (r.ok && /html/.test(r.headers.get('content-type') || '')) { const d = pageFromHtml(p, await r.text()); if (d) out.push(d); }
    } catch {}
    if (pauseMs) await new Promise(res => setTimeout(res, pauseMs));
  }
  if (out.length) { pages = out; builtAt = new Date().toISOString(); }
  log(`site search: ${out.length} pages indexed`);
  return out.length;
}
export const setPages = list => { pages = list; builtAt = new Date().toISOString(); };
export const status = () => ({ pages: pages.length, builtAt });

// ---------- live data ----------
let dataCache = null;
function dataDocs(db) {
  if (dataCache && Date.now() - dataCache.at < 10 * 60_000) return dataCache;
  const today = todayIso();
  const tournaments = [], halls = [], places = [], results = [];
  const cities = new Map();
  for (const t of SEO.listedTournaments(db)) {
    if (t.date < today) continue;
    const v = t.venue || {}, stName = STATE_NAMES[v.state] || v.state || '';
    const desc = `${v.name || ''} · ${v.city || ''}, ${v.state || ''}${t.game ? ' · ' + t.game : ''}`;
    tournaments.push({ kind: 'tournament', url: SEO.tournamentPath(db, t), title: t.name, date: t.date, desc,
      nt: norm(t.name), nd: norm(`${v.name} ${v.city} ${stName} ${v.state} ${t.game || ''} ${t.entry || ''}`), nx: '' });
    if (v.city && STATE_NAMES[v.state]) { const k = v.state + '|' + v.city.toLowerCase(); const c = cities.get(k) || { state: v.state, city: v.city, n: 0 }; c.n++; cities.set(k, c); }
  }
  for (const list of SEO.hallsByState(db).values()) for (const r of list) {
    const v = r.v || {};
    halls.push({ kind: 'hall', url: `/venue/${r.id}`, title: v.name, desc: [v.address, v.city, v.state].filter(Boolean).join(', ') + ` · ${r.events.length} tournament${r.events.length === 1 ? '' : 's'} lately`,
      nt: norm(v.name), nd: norm(`${v.city} ${STATE_NAMES[v.state] || ''} ${v.state} pool hall room bar`), nx: '' });
  }
  for (const [code, name] of Object.entries(STATE_NAMES)) {
    places.push({ kind: 'place', url: SEO.facetPath({ state: code }), title: `Pool tournaments in ${name}`, desc: `Upcoming tournaments, pool halls and results in ${name}.`, nt: norm(`${name} ${code}`), nd: norm('pool tournaments state'), nx: '', boost: 2 });
    places.push({ kind: 'place', url: SEO.hallsPath(code), title: `Pool halls in ${name}`, desc: `Pool rooms and bars with tournaments in ${name}.`, nt: norm(`${name} ${code} pool halls`), nd: '', nx: '' });
  }
  for (const c of cities.values()) places.push({ kind: 'place', url: SEO.facetPath({ state: c.state, city: c.city }), title: `Pool tournaments in ${c.city}, ${c.state}`,
    desc: `${c.n} upcoming tournament${c.n === 1 ? '' : 's'} in ${c.city}.`, nt: norm(`${c.city} ${STATE_NAMES[c.state]} ${c.state}`), nd: norm('pool tournaments city'), nx: '', boost: Math.min(3, c.n / 5) });
  const from = new Date(Date.parse(today + 'T00:00:00Z') - 400 * 864e5).toISOString().slice(0, 10);
  let res = [];
  try { res = TR.listRecent(db, { limit: 200_000 }); } catch {}
  for (const r of res) {
    if (r.date < from) break;
    const names = (r.places || []).map(p => p.name).filter(Boolean);
    const winners = (r.places || []).filter(p => p.place === 1).map(p => p.name).join(' & ');
    results.push({ kind: 'result', url: `/tournament-results?r=${encodeURIComponent(r.id)}`, title: r.name, date: r.date,
      desc: `${r.venue}, ${r.city}, ${r.state}${winners ? ' · Won by ' + winners : ''}`, players: names,
      nt: norm(r.name), nd: norm(`${r.venue} ${r.city} ${STATE_NAMES[r.state] || ''} ${r.state} ${r.game || ''} results winners`), nx: norm(names.join(' ')) });
  }
  dataCache = { at: Date.now(), tournaments, halls, places, results };
  return dataCache;
}
export const invalidate = () => { dataCache = null; };

// Run a search. Returns groups of results, best first.
export function search(db, q, { per = {} } = {}) {
  const ts = terms(q);
  if (!ts.length) return { q, terms: ts, total: 0, groups: [] };
  const phrase = ts.length > 1 ? ' ' + ts.join(' ') : '';
  const d = dataDocs(db);
  const full = norm(q).trim().split(' ').length > 1 ? norm(q).slice(0, -1) : '';
  const rank = (docs, max, tie) => docs.map(doc => ({ doc, s: score(doc, ts, phrase, full) })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || (tie ? tie(a.doc, b.doc) : 0)).slice(0, max).map(x => x.doc);
  const groups = [
    { key: 'page', label: 'Pages, guides and articles', items: rank(pages.concat(APP_PAGES), per.page || 25) },
    { key: 'place', label: 'States and cities', items: rank(d.places, per.place || 8) },
    { key: 'tournament', label: 'Upcoming tournaments', items: rank(d.tournaments, per.tournament || 25, (a, b) => a.date.localeCompare(b.date)) },
    { key: 'hall', label: 'Pool halls', items: rank(d.halls, per.hall || 15) },
    { key: 'result', label: 'Tournament results', items: rank(d.results, per.result || 20, (a, b) => b.date.localeCompare(a.date)) }
  ].filter(g => g.items.length);
  return { q, terms: ts, total: groups.reduce((a, g) => a + g.items.length, 0), groups };
}

// Bold the query words inside escaped text.
function hl(text, ts) {
  let h = esc(text);
  for (const t of ts) h = h.replace(new RegExp(`(^|[^a-z0-9])(${t}[a-z0-9]*)`, 'gi'), '$1<b>$2</b>');
  return h;
}
// A short piece of the page around the first query word (or the description).
function snippet(doc, ts) {
  if (doc.kind !== 'page' || !doc.text) return doc.desc || '';
  const low = doc.text.toLowerCase();
  let at = -1;
  for (const t of ts) { const m = low.search(new RegExp(`(^|[^a-z0-9])${t}`)); if (m >= 0 && (at < 0 || m < at)) at = m; }
  if (at < 0 || (doc.desc && ts.every(t => norm(doc.desc).includes(' ' + t)))) return doc.desc || doc.text.slice(0, 180);
  const start = Math.max(0, doc.text.lastIndexOf(' ', Math.max(0, at - 80)));
  const cut = doc.text.slice(start, start + 220);
  return (start > 0 ? '… ' : '') + cut.slice(0, cut.lastIndexOf(' ') > 150 ? cut.lastIndexOf(' ') : cut.length) + ' …';
}
const ICON = { page: '📄', place: '📍', tournament: '🎱', hall: '🏠', result: '🏆' };
const fmtDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function searchPage(db, cfg, q) {
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const r = q ? search(db, q) : null;
  const ts = r ? r.terms : [];
  const item = doc => {
    const players = doc.kind === 'result' && doc.players && ts.length ? doc.players.filter(n => ts.some(t => norm(n).includes(' ' + t))) : [];
    return `<li class="ss-item"><a class="ss-title" href="${esc(doc.url)}">${ICON[doc.kind] || ''} ${hl(doc.title, ts)}</a>
      <div class="ss-url">billiardactiontime.com${esc(decodeURI(doc.url).length > 70 ? decodeURI(doc.url).slice(0, 70) + '…' : decodeURI(doc.url))}</div>
      <p class="ss-snip">${doc.date ? `<span class="muted">${esc(fmtDate(doc.date))} · </span>` : ''}${hl(snippet(doc, ts), ts)}${players.length ? `<br><span class="muted">Player${players.length > 1 ? 's' : ''}:</span> ${players.slice(0, 4).map(n => hl(n, ts)).join(', ')}` : ''}</p></li>`;
  };
  const jump = r && r.groups.length > 1 ? `<p class="ss-jump">${r.groups.map(g => `<a href="#ss-${g.key}">${esc(g.label)} (${g.items.length})</a>`).join(' · ')}</p>` : '';
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <span>Search the website</span></nav>
  <div class="pagehead"><h1>🔎 Search the Website <span class="ss-new">NEW</span></h1><p>Search everything on Billiard Action Time: tournaments, pool halls, results and player names, guides, articles, trick shots and tools.</p></div>
  <form class="ss-big" action="${PATH}" method="get" role="search"><input type="search" name="q" value="${esc(q)}" placeholder="Try: 9-ball Michigan, break tips, a player's name…" aria-label="Search the website" maxlength="100" autofocus><button type="submit">Search</button></form>
  ${!q ? `<p class="muted">Type a word or two. Some ideas: <a href="${PATH}?q=scotch+doubles">scotch doubles</a> · <a href="${PATH}?q=how+to+break">how to break</a> · <a href="${PATH}?q=one+pocket">one pocket</a> · <a href="${PATH}?q=pool+halls+ohio">pool halls Ohio</a> · <a href="${PATH}?q=payout">payout</a></p>`
    : r.total ? `<p class="muted">${r.total} result${r.total === 1 ? '' : 's'} for <b>${esc(q)}</b></p>${jump}
      ${r.groups.map(g => `<section class="sec" id="ss-${g.key}"><h2>${esc(g.label)}</h2><ol class="ss-list">${g.items.map(item).join('')}</ol></section>`).join('')}`
    : `<div class="card"><p style="margin:0 0 8px">Nothing on the site matches <b>${esc(q)}</b>.</p><p class="muted" style="margin:0">Check the spelling, use fewer words, or try the <a href="/search?q=${encodeURIComponent(q)}">tournament finder</a>. You can also browse the <a href="/guides/">guides</a> or <a href="/tournaments/">tournaments by state</a>.</p></div>`}`;
  return SEO.layout(cfg, { title: q ? `${q}: Search the Website | Billiard Action Time` : 'Search the Website | Billiard Action Time',
    description: 'Search everything on Billiard Action Time: tournaments, pool halls, results, guides, articles and tools.', path: PATH, body, noindex: true });
}

