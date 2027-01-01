import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as D from './db.js';
import * as QZ from './quizzes.js';
import * as POLL from './polls.js';
import * as SS from './sitesearch.js';
import { STATE_NAMES } from './normalize.js';
import { GAMES, TABLE_SIZES, normalizeState, parseDate, parseTime, parseMoney, parseInteger, clean, detectLevel, zip5 } from './normalize.js';
import { safeUrl } from './mapping.js';
import { ingest, runSync } from './sync.js';
import { geocodePending } from './geocode.js';
import { readFlyer, readMoneyFlyer } from './scan.js';
import { placesPayload, citiesForState, statesList } from './places.js';
import { renderShareCard, renderSiteShareCard, renderHeadlineCard, moneyMatchContent } from './sharecard.js';

// Drawing a card takes a fraction of a second, so keep the most recent ones in memory.
const cardCache = new Map();
// Commit Railway built from (it sets RAILWAY_GIT_COMMIT_SHA) and when this process started.
const BUILD_INFO = Object.freeze({ commit: process.env.RAILWAY_GIT_COMMIT_SHA || 'unknown', built: new Date().toISOString() });
function cachedCard(key, make) {
  if (cardCache.has(key)) { const v = cardCache.get(key); cardCache.delete(key); cardCache.set(key, v); return v; }
  const png = make();
  cardCache.set(key, png);
  if (cardCache.size > 120) cardCache.delete(cardCache.keys().next().value);
  return png;
}
import { mosconiPage, mosconiIcs, mosconiLiveBannerHtml, MOSCONI_PATH, picksOpen, pickBarHtml, cleanWatchParty, watchPartyOpen } from './mosconi.js';
import { proEventsPage, PRO_EVENTS_PATH } from './proevents.js';
import { isBot, botName, pageFromHash, classifySource, PAGES } from './traffic.js';
import * as S from './stakes.js';
import * as A from './auctions.js';
import * as SEO from './seo.js';
import * as M from './matches.js';
import * as MM from './moneymatches.js';
import * as MP from './moneypages.js';
import { sponsorBannerHtml, SPONSORS } from './sponsor.js';
import { shotLinePage, SHOT_LINE_PATH } from './shotlinepage.js';
import { appPageFor, fillShell } from './apppages.js';
import { FONT_LINKS, socialLinksHtml, youtubeShortsHtml } from './social.js';
import { buildNewsletter } from './newsletter.js';
import { mailClubPage, cleanMailAddress, MAIL_CLUB_PATH } from './mailclub.js';
import * as PP from './practiceprogram.js';
import * as Y from './yearinreview.js';
import * as YP from './yirpages.js';
import { signupPage, signupQrPage, cleanSignup, SIGNUP_PATH, SIGNUP_QR_PATH, IN_PERSON } from './signup.js';
import * as GU from './guides.js';
import * as BL from './blog.js';
import { activityPayload } from './activity.js';
import * as TL from './tools.js';
import * as BR from './brackets.js';
import * as TS from './trickshots.js';
import * as GR from './gear.js';
import * as SL from './shotline.js';
import * as TR from './tresults.js';
import { giftGuidePage, GIFT_GUIDE_PATH } from './giftguide.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
// Google AdSense needs its script hosts, ad frames and reporting endpoints; everything else stays same-origin
// (inline scripts remain blocked).
const ADS = 'https://pagead2.googlesyndication.com https://tpc.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://www.googletagservices.com https://adservice.google.com https://www.google.com https://*.gstatic.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com';
// A video ad partner's player (src/ads.js) needs its own hosts: its script's host plus VIDEO_AD_HOSTS.
const VIDEO = (() => {
  const sc = String(process.env.VIDEO_PLAYER_SCRIPT || '').trim(), hosts = String(process.env.VIDEO_AD_HOSTS || '').split(/\s+/).filter(h => /^https:\/\/[a-z0-9*.-]+$/i.test(h));
  try { if (/^https:\/\//.test(sc)) hosts.unshift(new URL(sc).origin); } catch {}
  return hosts.join(' ');
})();
// Clickio (CLICKIO_TAG) runs an ad auction with dozens of bidders whose hosts change all the time, so when it's on,
// scripts, frames and connections may come from any https host (inline scripts stay blocked).
const OPEN_ADS = /\S/.test(process.env.CLICKIO_TAG || '') ? 'https:' : '';
const CSP = `default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-eval' ${ADS} ${VIDEO} ${OPEN_ADS}; frame-src ${ADS} ${VIDEO} ${OPEN_ADS} https://*.google.com https://www.youtube-nocookie.com; connect-src 'self' ${ADS} ${VIDEO} ${OPEN_ADS} https://*.google.com;${VIDEO ? " media-src 'self' https: blob:;" : ''} frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
const SECURITY = { 'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP };

// Fingerprinted CSS/JS: every HTML page links /styles.css, /app.js, ... as /styles.css?v=<content hash>, and
// those versioned URLs are cached for a year. A deploy changes the hash, so visitors always get the new file.
const ASSET_V = new Map();
for (const f of fs.readdirSync(PUBLIC_DIR)) if (/\.(css|js)$/.test(f) && f !== 'sw.js') ASSET_V.set(f, crypto.createHash('sha256').update(fs.readFileSync(path.join(PUBLIC_DIR, f))).digest('hex').slice(0, 10));
const ASSET_RE = new RegExp(`((?:href|src)=")/(${[...ASSET_V.keys()].map(f => f.replace(/\./g, '\\.')).join('|')})"`, 'g');
export const versionAssets = html => ASSET_V.size ? html.replace(ASSET_RE, (_, a, f) => `${a}/${f}?v=${ASSET_V.get(f)}"`) : html;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
function tokenOk(req, expected) {
  if (!expected) return false;
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  return !!m && crypto.timingSafeEqual(sha(m[1]), sha(expected));
}

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function readJson(req, limit = 3_000_000) {
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, 'Request is too large');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch { throw new HttpError(400, 'Body must be valid JSON'); }
}

function send(req, res, status, body, headers = {}) {
  const h = { ...SECURITY, ...headers };
  if (/^text\/html/.test(h['Content-Type'] || '')) body = versionAssets(Buffer.isBuffer(body) ? body.toString('utf8') : String(body));
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  for (const k of Object.keys(h)) if (h[k] == null) delete h[k];   // a route can drop a default header (embeds drop X-Frame-Options)
  if (buf.length > 1024 && /gzip/.test(req.headers['accept-encoding'] || '') && /json|text|javascript|svg|xml/.test(h['Content-Type'] || '')) {
    res.writeHead(status, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    return res.end(zlib.gzipSync(buf));
  }
  res.writeHead(status, h);
  res.end(buf);
}
const json = (req, res, status, obj, headers = {}) => send(req, res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', ...headers });

// ---- visitor submissions -------------------------------------------------
export function validateSubmission(b) {
  if (!b || typeof b !== 'object') return { error: 'Missing tournament details' };
  const s = (v, n) => clean(v).slice(0, n);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const name = s(b.name, 120), venueName = s(b.venue?.name, 120), date = parseDate(b.date);
  if (!name) return { error: 'Tournament name is required' };
  if (!date || date < yesterday) return { error: 'Enter a date that is today or later' };
  if (!venueName) return { error: 'Venue name is required' };
  const state = normalizeState(b.venue?.state), city = s(b.venue?.city, 80);
  if (!city || !state) return { error: 'City and state are required' };
  let flyer = null;
  if (b.flyer) {
    if (typeof b.flyer !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(b.flyer)) return { error: 'Flyer must be a PNG, JPG, WebP or GIF image' };
    if (b.flyer.length > 2_000_000) return { error: 'Flyer image is too large (2 MB max)' };
    flyer = b.flyer;
  }
  return {
    flyer,
    value: {
      name, date, time: parseTime(b.time), game: GAMES.includes(b.game) ? b.game : 'Other', gameRaw: null,
      entry: parseMoney(b.entry), added: parseMoney(b.added), race: s(b.race, 40) || null, format: s(b.format, 60) || null,
      playerLimit: parseInteger(b.limit), level: detectLevel(name), tableSize: TABLE_SIZES.includes(b.tableSize) ? b.tableSize : null,
      directorName: s(b.director?.name, 80) || null, directorPhone: s(b.director?.phone, 30) || null, directorEmail: s(b.director?.email, 120) || null,
      registrationUrl: safeUrl(b.registrationUrl), website: safeUrl(b.website), notes: s(b.notes, 1000) || null, flyerUrl: null,
      venue: { name: venueName, address: s(b.venue?.address, 120), city, state, zip: zip5(b.venue?.zip), phone: s(b.venue?.phone, 30) || null, lat: null, lng: null, tables: null }
    }
  };
}

// ---- the server ------------------------------------------------------------
const INDEXNOW_KEY = '7c1f4a9e2b6d48d3a05e9f1c3b8d2e6a';   // public by design: served at /<key>.txt to prove we own the site
export function createApp(db, cfg, { fetchFn = fetch, log = () => {}, geo = null } = {}) {
  // Free 30-Day Practice Program: every new subscriber is emailed a one-time download link (see practiceprogram.js).
  PP.initPracticeTables(db);
  const ppFile = fileURLToPath(new URL('../content/practice/program.pdf.enc', import.meta.url));
  let ppPdf;   // loaded on first download
  const ppMailer = PP.makeMailer({ RESEND_API_KEY: cfg.resendKey, MAIL_FROM: cfg.mailFrom }, fetchFn);
  const welcome = email => {
    const token = PP.makeLink(db, email, 'signup');
    PP.sendLink(db, ppMailer, cfg.publicUrl, token).then(ok => log(ok ? 'practice program emailed' : 'practice program email waiting')).catch(() => {});
  };
  const addSub = (email, campaign) => { const added = D.addSubscriber(db, email, campaign); if (added) welcome(email); return added; };
  if (ppMailer) setInterval(() => PP.sendPending(db, ppMailer, cfg.publicUrl).catch(() => {}), 5 * 60_000).unref();
  // 2026 Year in Review ($19.99 PDF): orders, Stripe checkout and download links (see yearinreview.js).
  Y.initTables(db);
  POLL.initPolls(db);
  db.exec(`CREATE TABLE IF NOT EXISTS email_opens (day TEXT NOT NULL, kind TEXT NOT NULL, sent TEXT NOT NULL, visitor TEXT NOT NULL, opens INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (day, kind, sent, visitor))`);
  const yirFile = fileURLToPath(new URL('../content/yir/year-in-review-2026.pdf.enc', import.meta.url));
  let yirPdf;   // loaded on first download
  const yirReady = () => /^(sk|rk)_(live|test)_[A-Za-z0-9_-]{10,}$/.test(cfg.stripeKey || '');   // newer Stripe keys contain dashes
  const yirPaid = async (session) => {
    const order = Y.markPaid(db, session);
    if (order && !order.emailed_at) Y.sendOrderEmail(db, ppMailer, cfg.publicUrl, order.id).then(ok => log(ok ? 'year in review emailed' : 'year in review email waiting')).catch(() => {});
    return order;
  };
  if (ppMailer) setInterval(() => Y.sendPending(db, ppMailer, cfg.publicUrl).catch(() => {}), 5 * 60_000).unref();
  // Copy a listing's flyer into our database, so it's served from billiardactiontime.com from then on.
  async function copyFlyer(id, src) {
    try {
      const r = await fetchFn(src, { signal: AbortSignal.timeout(10000) });
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const buf = Buffer.from(await r.arrayBuffer());
      if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type) || buf.length > 6_000_000) return null;
      D.saveFlyer(db, id, `data:${type};base64,${buf.toString('base64')}`);
      return { type, buf };
    } catch { return null; }
  }
  // In the background, copy upcoming listings' flyers a few at a time (5 a minute), so every flyer is ours.
  setInterval(async () => {
    for (const r of D.flyersToCopy(db, 5)) {
      if (!/^https:\/\/[^\s"']+\.(jpe?g|png|webp)(\?|$)/i.test(r.flyer_url) || !(await copyFlyer(r.id, r.flyer_url))) D.saveFlyer(db, r.id, '');   // '' = tried, no usable picture
    }
  }, 60_000).unref();
  const hits = new Map();
  const limited = ip => {
    const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 3_600_000);
    if (list.length >= 10) { hits.set(ip, list); return true; }
    list.push(now); hits.set(ip, list); return false;
  };
  // General-purpose limiter: at most `max` hits per `windowMs` for a key.
  const joinHits = new Map(), fastHits = new Map(), outHits = new Map();
  function limitedBy(store, key, max, windowMs) {
    const now = Date.now(), list = (store.get(key) || []).filter(t => now - t < windowMs);
    if (list.length >= max) { store.set(key, list); return true; }
    list.push(now); store.set(key, list);
    if (store.size > 20_000) store.clear();
    return false;
  }
  // Behind Railway's proxy every request arrives from the proxy's own address, so the real
  // visitor IP has to come from the proxy's headers (Railway sets X-Real-IP). Without this,
  // everyone looks like the same person and the visitor counts collapse to 1 a day.
  const behindProxy = !!(process.env.TRUST_PROXY || process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_ENVIRONMENT_NAME);
  const clientIp = req => (behindProxy ? String(req.headers['x-real-ip'] || '').trim() || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || 'unknown';
  const admin = req => { if (!tokenOk(req, cfg.adminToken)) throw new HttpError(cfg.adminToken ? 401 : 403, cfg.adminToken ? 'Invalid admin token' : 'Admin is disabled until ADMIN_TOKEN is set'); };
  // Privacy-friendly visit counter: hashes IP+day+secret, so nothing identifying is stored
  // and the same person only counts once per day. Writes are batched in memory and flushed to
  // SQLite on a timer (never inline on a request) because node:sqlite is synchronous and a
  // disk write on every page load would stall the whole server's event loop.
  const pendingViews = new Map();
  const visitorId = (req, day) => sha(clientIp(req) + '|' + day + '|' + (cfg.adminToken || 'bat-salt')).toString('hex').slice(0, 32);
  let ownHosts = [];
  try { ownHosts = [new URL(cfg.publicUrl).hostname.replace(/^www\./, '')]; } catch {}
  const SHORT_LINKS = { tt: ['tiktok', 'bio'], ig: ['instagram', 'bio'], yt: ['youtube', 'channel'], fb: ['facebook', 'post'] };
  // Pages that are not tournaments, venues or state lists (guides, blog, tools...): in the sitemap and in site search.
  const sitemapExtra = () => [{ path: MOSCONI_PATH, pri: '0.9' }, { path: PRO_EVENTS_PATH, pri: '0.8' }, { path: '/tournament-results', pri: '0.7' }, { path: '/blog/', pri: '0.8' }, { path: BL.LEARN_PATH, pri: '0.8' }, ...BL.POSTS.map(b => ({ path: `/blog/${b.slug}`, lastmod: b.date, pri: '0.7' })), { path: '/quizzes/', pri: '0.7' }, ...QZ.QUIZZES.map(q => ({ path: `/quizzes/${q.slug}`, pri: '0.6' })), { path: '/guides/', pri: '0.8' }, ...GU.GUIDES.map(g => ({ path: `/guides/${g.slug}`, pri: '0.7' })), { path: '/tools/', pri: '0.8' }, ...TL.TOOLS.map(t => ({ path: `/tools/${t.slug}`, pri: '0.8' })), { path: '/tools/brackets/', pri: '0.8' }, { path: '/directors/', pri: '0.8' }, { path: '/link-to-us', pri: '0.5' }, { path: '/advertise', pri: '0.5' }, { path: SHOT_LINE_PATH, pri: '0.7' }, { path: '/gear/', pri: '0.7' }, { path: GIFT_GUIDE_PATH, pri: '0.7' }, ...GR.BUYING.map(b => ({ path: `/gear/${b.slug}`, pri: '0.7' })), { path: '/trick-shots/', pri: '0.8' }, ...TS.SHOTS.map(t => ({ path: `/trick-shots/${t.slug}`, pri: '0.7' })), ...BR.BRACKET_SIZES.map(n => ({ path: `/tools/brackets/${n}`, pri: '0.7' })), { path: '/about', pri: '0.5' }, { path: '/contact', pri: '0.4' }, { path: MAIL_CLUB_PATH, pri: '0.5' }, { path: Y.PATH, pri: '0.8' }, { path: '/terms', pri: '0.3' },];
  // Bots, crawlers, scripts and our own site checks: counted by name (never as visitors), saved with the other counts.
  const pendingBots = new Map();
  const pendingResultsStates = new Map();
  const pendingSearches = new Map();   // site search: what people type   // results page: which state people pick
  function noteBot(req) {
    const k = D.todayIso() + '|' + botName(req.headers['user-agent']);
    if (pendingBots.size < 5_000 || pendingBots.has(k)) pendingBots.set(k, (pendingBots.get(k) || 0) + 1);
  }
  function trackVisit(req, page, { article } = {}) {
    try {
      if (isBot(req.headers['user-agent'])) { noteBot(req); return; }
      const day = D.todayIso();
      const visitor = visitorId(req, day);
      noteGeo(req, day, visitor);
      pendingViews.set(day + '|' + visitor, [day, visitor]);
      let utm = '', campaign = '';
      try { const q = new URL(req.url, 'http://x').searchParams; utm = q.get('utm_source') || ''; campaign = q.get('utm_campaign') || ''; } catch {}
      if (page) recordPage(req, day, visitor, page, { ref: req.headers.referer, utm, campaign });
      if (article && pendingArticles.size < 50_000) pendingArticles.set(day + '|' + visitor + '|' + article, [day, visitor, article]);
    } catch {}
  }
  // Visitor locations (country, state) waiting to be saved; geoSeen avoids looking up the same visitor twice.
  const pendingGeo = new Map(), geoSeen = new Set();
  // Time on site (from /api/engage), added up in memory and saved with the other counts.
  const pendingEngage = new Map();
  function noteGeo(req, day, visitor) {   // location once per visitor per day
    const vk = day + '|' + visitor;
    if (!geo || geoSeen.has(vk) || pendingGeo.size >= 50_000) return;
    geoSeen.add(vk); if (geoSeen.size > 200_000) geoSeen.clear();
    try { const loc = geo.locate(clientIp(req)); if (loc) pendingGeo.set(vk, [day, visitor, loc.country, loc.countryName, loc.region, loc.org, loc.hosting]); } catch {}
  }
  // Which article each visitor read (for "Most read this week" in the weekly email).
  const pendingArticles = new Map();
  // Which page, and where the visitor came from. Batched and flushed with the counts above.
  const pendingPages = new Map();
  // utm_campaign per visitor (e.g. mosconi2026 vs bio), so the admin can compare short links and posts.
  const pendingCampaigns = new Map();
  const cleanCampaign = c => String(c || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40);
  function recordPage(req, day, visitor, page, { ref, utm, campaign } = {}) {
    const k = day + '|' + visitor + '|' + page;
    const source = classifySource({ ref, utm, ua: req.headers['user-agent'], ownHosts });
    const camp = cleanCampaign(campaign);
    if (camp && pendingCampaigns.size < 50_000) pendingCampaigns.set(day + '|' + visitor + '|' + camp, [day, visitor, camp, source]);
    const had = pendingPages.get(k);
    if (had) { had[4]++; return; }   // every view counts
    if (pendingPages.size >= 50_000) return;
    pendingPages.set(k, [day, visitor, page, source, 1]);
  }
  // Campaign a visitor arrived with today (not yet flushed, else stored), used to credit email signups.
  function visitorCampaign(req) {
    try {
      const day = D.todayIso(), visitor = visitorId(req, day);
      let found = null;
      for (const [d, v, c] of pendingCampaigns.values()) if (d === day && v === visitor) found = c;
      return found || D.campaignForVisitor(db, day, visitor);
    } catch { return null; }
  }
  function flushPageviews() {
    if (pendingSearches.size) {
      const r = [...pendingSearches.values()]; pendingSearches.clear();
      try { D.recordSiteSearches(db, r); } catch (err) { log('site search flush failed: ' + (err.message || err)); }
    }
    if (pendingResultsStates.size) {
      const r = [...pendingResultsStates.values()]; pendingResultsStates.clear();
      try { D.recordResultsStates(db, r); } catch (err) { log('results state flush failed: ' + (err.message || err)); }
    }
    if (pendingBots.size) {
      const b = [...pendingBots.entries()].map(([k, n]) => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1), n]; });
      pendingBots.clear();
      try { D.recordBotHits(db, b); } catch (err) { log('bot count flush failed: ' + (err.message || err)); }
    }
    if (pendingEngage.size) {
      const e = [...pendingEngage.values()];
      pendingEngage.clear();
      try { D.recordPageTimeBulk(db, e); } catch (err) { log('time-on-site flush failed: ' + (err.message || err)); }
    }
    if (pendingGeo.size) {
      const g = [...pendingGeo.values()];
      pendingGeo.clear();
      try { D.recordVisitGeoBulk(db, g); } catch (e) { log('location flush failed: ' + (e.message || e)); }
    }
    if (pendingCampaigns.size) {
      const camps = [...pendingCampaigns.values()];
      pendingCampaigns.clear();
      try { D.recordCampaignsBulk(db, camps); } catch (e) { log('campaign flush failed: ' + (e.message || e)); }
    }
    if (pendingArticles.size) {
      const reads = [...pendingArticles.values()];
      pendingArticles.clear();
      try { D.recordArticleViewsBulk(db, reads); } catch (e) { log('article view flush failed: ' + (e.message || e)); }
    }
    if (pendingPages.size) {
      const pages = [...pendingPages.values()];
      pendingPages.clear();
      try { D.recordVisitsBulk(db, pages); } catch (e) { log('visit flush failed: ' + (e.message || e)); }
    }
    if (!pendingViews.size) return;
    const entries = [...pendingViews.values()];
    pendingViews.clear();
    try { D.recordPageviewsBulk(db, entries); } catch (e) { log('pageview flush failed: ' + (e.message || e)); }
  }
  const pvTimer = setInterval(flushPageviews, 20_000);
  pvTimer.unref?.();

  async function syncNow() {
    const r = await runSync(db, cfg, { fetchFn, log });
    if (r.status === 'ok') await geocodePending(db, cfg, { fetchFn, log });
    return r;
  }

  // Home page description from the live listings, e.g. "Find 1,240 upcoming pool tournaments in 41 states and 304 pool halls...".
  let homeDescCache = null;
  function homeDescription() {
    if (homeDescCache && Date.now() - homeDescCache.at < 600_000) return homeDescCache.text;
    const up = SEO.listedTournaments(db).filter(t => t.date >= D.todayIso());
    const states = new Set(up.map(t => t.venue.state)).size, halls = SEO.hallCount(db), n = x => x.toLocaleString('en-US');
    const text = up.length ? `Find ${n(up.length)} upcoming pool and billiards tournaments in ${n(states)} states and ${n(halls)} pool halls. Browse by state and city, see what's on tonight and get a free daily email.` : '';
    homeDescCache = { at: Date.now(), text };
    return text;
  }
  // The app shell (index.html) for the home page (page = null) or one app section, see apppages.js.
  function shellHtml(page) {
    let body = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8')
      .replace('<!--SPONSOR-->', sponsorBannerHtml() + (page ? '' : mosconiLiveBannerHtml())).replace('<!--ADS_HEAD-->', SEO.adsHead(cfg))
      .replace('<!--FONTS-->', FONT_LINKS).replace('<!--SOCIAL-->', socialLinksHtml())
      .replace('<!--PROMO_NAV-->', D.todayIso() < '2026-12-01' ? '<a href="/mosconi-cup-2026">🏆 Mosconi Cup</a>' : '');
    try { SEO.ensureFooter(db); body = body.replace('<!--SEO_LINKS-->', SEO.homeLinksHtml(db)); } catch (e) { log('seo links failed: ' + e.message); }
    let homeIntro = '';
    let homeDesc = '';
    if (!page) try { homeIntro = SEO.homeIntroHtml(db); homeDesc = homeDescription(); } catch (e) { log('home intro failed: ' + e.message); }
    // "Latest Shorts" strip below the home page's tournament list (home only; the app hides it on other views).
    let shorts = '';
    if (!page) try { const h = youtubeShortsHtml(); shorts = h ? `<div class="wrap" id="homeShorts">${h}</div>` : ''; } catch (e) { log('shorts strip failed: ' + e.message); }
    body = body.replace('<!--SHORTS-->', shorts);
    return fillShell(body, cfg, page, { homeIntro, homeDesc });
  }

  async function route(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname, m = req.method;
    let x;
    // www.billiardactiontime.com -> billiardactiontime.com (one address for visitors and search engines).
    if (/^www\./i.test(req.headers.host || '') && /^https:\/\/(?!www\.)/.test(cfg.publicUrl)) { res.writeHead(301, { Location: cfg.publicUrl + req.url, 'Cache-Control': 'public, max-age=86400', 'Strict-Transport-Security': 'max-age=31536000' }); return res.end(); }

    // Private admin tool. Same gate as /api/admin: no token, no files. Checked before the public
    // static handler so nothing under this path can be served from public/.
    if (SL.isShotlinePath(p)) {
      const secure = cfg.publicUrl.startsWith('https://');
      if (!cfg.adminToken) throw new HttpError(403, 'Admin is disabled until ADMIN_TOKEN is set');
      if (!tokenOk(req, cfg.adminToken) && !SL.cookieOk(req, db, cfg.adminToken)) throw new HttpError(401, 'Invalid admin token');
      const headers = { ...SL.privateHeaders(), 'Set-Cookie': SL.sessionCookie(db, cfg.adminToken, { secure }) };
      if (m !== 'GET' && m !== 'HEAD') return json(req, res, 404, { error: 'Not found' }, headers);
      const file = SL.resolveFile(p);
      if (!file) return json(req, res, 404, { error: 'Not found' }, headers);
      return send(req, res, 200, fs.readFileSync(file), { 'Content-Type': SL.contentType(file), ...headers });
    }

    if (m === 'GET' && p === '/api/health') return json(req, res, 200, { ok: true });

    // Which build is live (Grok item 53): lets routines spot a push that never deployed.
    if (m === 'GET' && p === '/version.json') return json(req, res, 200, BUILD_INFO, { 'Cache-Control': 'no-store' });

    // LIVE NOW streams (content/live-now.json): only the ones still running.
    if (m === 'GET' && p === '/api/live-now') {
      let streams = [];
      try { streams = (JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, '..', 'content', 'live-now.json'), 'utf8')).streams || [])
        .filter(x => x && x.title && /^https:\/\//.test(x.url || '') && Date.parse(x.until) > Date.now()).map(x => ({ title: String(x.title).slice(0, 140), url: x.url, where: x.where ? String(x.where).slice(0, 80) : null, until: x.until })); } catch {}
      return json(req, res, 200, { streams }, { 'Cache-Control': 'public, max-age=60' });
    }
    if (m === 'GET' && p === '/api/config') return json(req, res, 200, { scan: !!cfg.anthropicKey });

    // Beacon the browser app sends on each page it shows: {page, ref, utm}. Only whitelisted
    // page names are kept, and bots are ignored, so this can't be used to stuff the stats.
    // Outbound clicks on Amazon gear links (sent by /track-out.js): counted with the sponsor ad clicks.
    if (m === 'POST' && p === '/api/track-out') {
      const b = await readJson(req, 2000).catch(() => null);
      const kind = ['amazon', 'shotline-signup', 'shotline-share', 'newsletter-biz', 'live-now', 'yir-banner', 'yir-popup', 'yir-popup-view', 'yir-popup-close'].includes(b?.kind) ? b.kind : null;   // shotline-signup: a click on a Shot Line sign-up link or button
      if (kind && !isBot(req.headers['user-agent']) && !limitedBy(outHits, clientIp(req), 60, 3_600_000)) {
        try {
          const day = D.todayIso();
          const page = typeof b.page === 'string' && b.page.startsWith('/') ? b.page.replace(/[^\w\/#.:-]/g, '').slice(0, 120) || '/' : '(unknown page)';
          D.recordSponsorClick(db, { day, visitor: visitorId(req, day), sponsor: kind, page });
        } catch (e) { console.warn('outbound click not recorded:', e.message); }
      }
      return send(req, res, 204, '');
    }
    // Time on page (public/engage.js sends this when a page is left or hidden). Bots and cloud networks are ignored.
    if (m === 'POST' && p === '/api/engage') {
      const b = await readJson(req, 2000).catch(() => null);
      const page = typeof b?.page === 'string' ? b.page.replace(/[?].*$/, '').replace(/[^\w\/#.-]/g, '').slice(0, 80) : '';
      const ms = Math.max(0, Math.min(Number(b?.ms) || 0, 30 * 60_000));
      if (page && page.startsWith('/') && !isBot(req.headers['user-agent']) && pendingEngage.size < 50_000) {
        const loc = geo ? geo.locate(clientIp(req)) : null;
        if (!loc?.hosting) {
          const day = D.todayIso(), visitor = visitorId(req, day), k = day + '|' + visitor + '|' + page;
          const e = pendingEngage.get(k) || { day, visitor, page, ms: 0, views: 0, last: 0 };
          e.ms += Math.round(ms); e.views += b.view ? 1 : 0; e.last = Date.now();
          pendingEngage.set(k, e);
        }
      }
      return send(req, res, 204, '');
    }
    // Upcoming tournaments in the visitor's own state (from their location), for the "near you" boxes.
    // Results links in the daily email: count the click (one per click, bots ignored), then open that result.
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/r\/(all|dp\d{1,12}|cu-[a-z0-9-]{1,80}|\d{1,12})$/))) {
      if (m === 'GET' && !isBot(req.headers['user-agent'])) {
        try { const day = D.todayIso(); D.recordSponsorClick(db, { day, visitor: visitorId(req, day), sponsor: 'email-results', page: '/r/' + x[1] }); } catch (e) { console.warn('email click not recorded:', e.message); }
      }
      res.writeHead(302, { Location: x[1] === 'all' ? '/tournament-results' : '/tournament-results?r=' + x[1], 'Cache-Control': 'no-store' }); return res.end();
    }
    if (m === 'GET' && p === '/api/tournament-result') {
      const r = TR.getOne(db, url.searchParams.get('id'));
      return r ? json(req, res, 200, r, { 'Cache-Control': 'public, max-age=300' }) : json(req, res, 404, { error: 'Result not found' });
    }
    // Results between two dates with at least N players (the daily email's results list).
    if (m === 'GET' && p === '/api/results-list') {
      const d = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;
      const to = d(url.searchParams.get('to')) || new Date().toISOString().slice(0, 10);
      const from = d(url.searchParams.get('from')) || to;
      const min = Math.max(0, Math.min(500, Number(url.searchParams.get('min')) || 20));
      return json(req, res, 200, { from, to, min, results: TR.listRange(db, { from, to, min, fillStates: url.searchParams.get('fill') === '1' }).slice(0, 500) }, { 'Cache-Control': 'public, max-age=300' });
    }
    // This week's results for the home page box and the daily email; uses the visitor's state when we know it.
    if (m === 'GET' && p === '/api/results-week') {
      let st = normalizeState(url.searchParams.get('state') || '');
      if (!st && url.searchParams.get('near') && geo) { const loc = geo.locate(clientIp(req)); if (loc && loc.country === 'US' && !loc.hosting) st = Object.keys(STATE_NAMES).find(c => STATE_NAMES[c] === loc.region) || ''; }
      const w = TR.weekSummary(db, { state: st });
      return json(req, res, 200, { ...w, stateName: st ? STATE_NAMES[st] : null }, { 'Cache-Control': st && url.searchParams.get('near') ? 'private, no-store' : 'public, max-age=600' });
    }
    if (m === 'GET' && p === '/api/near-me') {
      const loc = geo ? geo.locate(clientIp(req)) : null;
      const st = loc && loc.country === 'US' && !loc.hosting ? Object.keys(STATE_NAMES).find(c => STATE_NAMES[c] === loc.region) : null;
      if (!st) return json(req, res, 200, { state: null }, { 'Cache-Control': 'private, no-store' });
      const today = D.todayIso(), end = new Date(Date.parse(today + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 10);
      const all = SEO.listedTournaments(db).filter(t => t.venue.state === st && t.date >= today && t.date <= end)
        .sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')));
      let results = [];
      try { results = TR.listRecent(db, { state: st, limit: 3 }).map(r => ({ name: r.name, venue: r.venue, city: r.city, date: r.date, winner: r.places[0]?.name || '' })); } catch {}
      return json(req, res, 200, {
        state: st, stateName: STATE_NAMES[st], count: all.length, tonight: all.filter(t => t.date === today).length,
        tournaments: all.slice(0, 6).map(t => ({ name: t.name, date: t.date, time: t.time || null, game: t.game || null, venue: t.venue.name, city: t.venue.city, path: SEO.tournamentPath(db, t) })),
        statePath: SEO.legacyStatePath(st), tonightPath: SEO.tonightPath(st), results
      }, { 'Cache-Control': 'private, no-store' });
    }
    if (m === 'POST' && p === '/api/track') {
      const b = await readJson(req, 4000).catch(() => null);
      const page = typeof b?.page === 'string' ? pageFromHash(b.page) : null;
      if (page && isBot(req.headers['user-agent'])) noteBot(req);
      if (page && !isBot(req.headers['user-agent'])) {
        const day = D.todayIso(), visitor = visitorId(req, day);
        noteGeo(req, day, visitor);
        pendingViews.set(day + '|' + visitor, [day, visitor]);
        recordPage(req, day, visitor, page, { ref: typeof b.ref === 'string' ? b.ref.slice(0, 500) : '', utm: typeof b.utm === 'string' ? b.utm : '', campaign: typeof b.campaign === 'string' ? b.campaign : '' });
      }
      return send(req, res, 204, '');
    }

    if (m === 'GET' && p === '/api/places') {
      const state = normalizeState(url.searchParams.get('state'));
      if (url.searchParams.has('state')) {
        if (!state) return json(req, res, 400, { error: 'Unknown state' });
        return json(req, res, 200, { state, cities: citiesForState(db, cfg, state) }, { 'Cache-Control': 'public, max-age=300' });
      }
      return json(req, res, 200, placesPayload(db, cfg), { 'Cache-Control': 'public, max-age=300' });
    }

    if (m === 'POST' && p === '/api/scan') {
      if (!cfg.anthropicKey) return json(req, res, 501, { error: 'Flyer reading is not set up on this site' });
      if (limited(clientIp(req) + ':scan')) return json(req, res, 429, { error: 'Too many flyers. Try again in an hour.' });
      const b = await readJson(req);
      if (!b || typeof b.image !== 'string' || b.image.length > 2_000_000) return json(req, res, 400, { error: 'Send a flyer image under 2 MB' });
      try { return json(req, res, 200, { fields: await readFlyer(b.image, cfg, { fetchFn }) }); }
      catch (e) { return json(req, res, 502, { error: e.message }); }
    }

    // Mosconi Cup "Pick the winner" (one pick per visitor; optional email joins the list tagged mosconi-pick).
    if (m === 'POST' && p === '/api/mosconi-pick') {
      if (!picksOpen()) return json(req, res, 403, { error: 'Picks are closed. Play has started!' });
      if (limitedBy(joinHits, clientIp(req) + ':pick', 10, 3_600_000)) return json(req, res, 429, { error: 'Too many tries. Try again later.' });
      const b = (await readJson(req)) || {};
      const team = b.team === 'europe' || b.team === 'usa' ? b.team : null;
      if (!team) return json(req, res, 400, { error: 'Pick Europe or USA' });
      const loser = Number(b.loser);
      const score = Number.isInteger(loser) && loser >= 0 && loser <= 10 ? `11-${loser}` : null;
      const email = clean(b.email).toLowerCase();
      if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)) return json(req, res, 400, { error: 'Check your email address (or leave it blank)' });
      if (isBot(req.headers['user-agent'])) return json(req, res, 200, { ok: true, bar: '' });
      D.addMosconiPick(db, sha(clientIp(req) + '|mosconi-pick|' + (cfg.adminToken || 'bat-salt')).toString('hex').slice(0, 32), team, score);
      if (email) addSub(email, 'mosconi-pick');
      return json(req, res, 200, { ok: true, subscribed: !!email, bar: pickBarHtml(D.mosconiPickStats(db)) });
    }
    // Mosconi Cup watch party submissions: saved for the owner to approve, never shown until approved.
    if (m === 'POST' && p === '/api/watch-party') {
      if (!watchPartyOpen()) return json(req, res, 403, { error: 'Watch party listings are closed for this year.' });
      if (limitedBy(joinHits, clientIp(req) + ':watch', 5, 3_600_000)) return json(req, res, 429, { error: 'Too many tries. Try again later.' });
      const r = cleanWatchParty((await readJson(req)) || {});
      if (r.error) return json(req, res, 400, { error: r.error });
      if (isBot(req.headers['user-agent'])) return json(req, res, 201, { ok: true });
      D.addWatchParty(db, r.value);
      if (r.value.subscribe) addSub(r.value.email, 'watch-party');
      return json(req, res, 201, { ok: true, subscribed: r.value.subscribe });
    }
    // The Weekly Rack by mail: saves a home mailing address (private, admin-only). Optional email can join the daily list.
    if (m === 'POST' && p === '/api/mail-club') {
      if (limitedBy(joinHits, clientIp(req) + ':mail', 8, 3_600_000)) return json(req, res, 429, { error: 'Too many tries. Try again later.' });
      const b = (await readJson(req)) || {};
      if (clean(b.website)) return json(req, res, 201, { ok: true });   // hidden field only bots fill in
      const r = cleanMailAddress(b);
      if (r.error) return json(req, res, 400, { error: r.error });
      if (isBot(req.headers['user-agent'])) return json(req, res, 201, { ok: true });
      D.addMailAddress(db, r.value, visitorCampaign(req));
      if (r.value.subscribe) addSub(r.value.email, 'mail-club');
      log('mailing address added');
      return json(req, res, 201, { ok: true, subscribed: r.value.subscribe });
    }
    // Shot Line invite sign-up: its own list (not the daily email list), sent out separately by the owner.
    if (m === 'POST' && p === '/api/shotline-invite') {
      if (limited(clientIp(req) + ':form')) return json(req, res, 429, { error: 'Too many requests. Try again later.' });
      const b = (await readJson(req)) || {};
      const email = clean(b.email).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json(req, res, 400, { error: 'Enter a valid email address' });
      if (!isBot(req.headers['user-agent'])) {
        const day = D.todayIso(), spot = ['home', 'invite-page'].includes(b.spot) ? b.spot : 'other';
        if (D.addShotLineInvite(db, { email, spot, visitor: visitorId(req, day), day })) log('shot line invite sign-up');
      }
      return json(req, res, 200, { ok: true });
    }
    // In-person sign-up page: many people sign up from one phone, so it gets its own, looser limit.
    if (m === 'POST' && p === '/api/signup-in-person') {
      if (limitedBy(fastHits, clientIp(req) + ':inperson', 120, 3_600_000)) return json(req, res, 429, { error: 'Too many sign-ups from this device. Try again later.' });
      const b = (await readJson(req)) || {};
      if (clean(b.website)) return json(req, res, 200, { ok: true });   // honeypot filled: a bot
      const r = cleanSignup(b);   // one part at a time: email, phone or mailing address
      if (r.error) return json(req, res, 400, { error: r.error });
      const v = r.value;
      if (v.kind === 'phone') { D.addPhone(db, { phone: v.phone, name: v.name }, IN_PERSON); log('in-person phone sign-up'); return json(req, res, 200, { ok: true }, { 'Cache-Control': 'no-store' }); }
      if (v.kind === 'address') { D.addMailAddress(db, v.address, IN_PERSON); log('in-person mailing address'); return json(req, res, 200, { ok: true }, { 'Cache-Control': 'no-store' }); }
      const added = addSub(v.email, IN_PERSON);
      if (added) log('in-person sign-up');
      return json(req, res, 200, { ok: true, already: !added }, { 'Cache-Control': 'no-store' });
    }
    if (m === 'POST' && (p === '/api/claims' || p === '/api/reports' || p === '/api/subscribe')) {
      if (limited(clientIp(req) + ':form')) return json(req, res, 429, { error: 'Too many requests. Try again later.' });
      const b = (await readJson(req)) || {};
      if (p === '/api/subscribe') {
        const email = clean(b.email).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json(req, res, 400, { error: 'Enter a valid email address' });
        if (isBot(req.headers['user-agent'])) D.addSubscriber(db, email, null);
        else addSub(email, ['mosconi', 'popup', 'banner', 'practice'].includes(b.source) ? b.source : visitorCampaign(req));
        return json(req, res, 200, { ok: true });
      }
      const tid = Number(b.tournamentId);
      if (!D.getTournament(db, tid, { includeHidden: true })) return json(req, res, 404, { error: 'Tournament not found' });
      if (p === '/api/claims') {
        const email = clean(b.email).toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(req, res, 400, { error: 'Enter a valid email address' });
        D.addClaim(db, tid, email, clean(b.name).slice(0, 80));
      } else {
        const msg = clean(b.message).slice(0, 1000);
        if (!msg) return json(req, res, 400, { error: 'Describe what is wrong' });
        D.addReport(db, tid, msg);
      }
      return json(req, res, 201, { ok: true });
    }

    if (m === 'GET' && p === '/api/tournaments') {
      const from = parseDate(url.searchParams.get('from')) || D.todayIso();
      const list = D.listTournaments(db, { from, to: parseDate(url.searchParams.get('to')) || undefined, state: normalizeState(url.searchParams.get('state')), limit: Math.min(Number(url.searchParams.get('limit')) || 20000, 50000) });
      return json(req, res, 200, { generatedAt: new Date().toISOString(), tournaments: list }, { 'Cache-Control': 'public, max-age=60' });
    }
    if (m === 'GET' && p === '/api/tournaments/past') {
      const state = normalizeState(url.searchParams.get('state'));
      const limit = Math.min(Number(url.searchParams.get('limit')) || 30, 100);
      const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0);
      const list = D.listPastTournaments(db, { state, limit, offset });
      const total = D.countPastTournaments(db, { state });
      return json(req, res, 200, { tournaments: list, total, offset, limit }, { 'Cache-Control': 'public, max-age=300' });
    }
    if (m === 'GET' && (x = p.match(/^\/api\/tournaments\/(\d+)$/))) {
      const t = D.getTournament(db, Number(x[1]));
      return t ? json(req, res, 200, { ...t, pageUrl: t.status === 'published' ? cfg.publicUrl + SEO.tournamentPath(db, t) : null }) : json(req, res, 404, { error: 'Tournament not found' });
    }
    if ((x = p.match(/^\/api\/tournaments\/(\d+)\/going$/)) && (m === 'GET' || m === 'POST')) {
      const id = Number(x[1]), t = D.getTournament(db, id);
      if (!t || t.status !== 'published') return json(req, res, 404, { error: 'Tournament not found' });
      const voter = clean(req.headers['x-voter']).slice(0, 64);
      const key = voter.length >= 16 ? MM.voterKey(voter, cfg.adminToken || 'bat') : null;
      if (m === 'GET') return json(req, res, 200, { count: D.goingCount(db, id), mine: D.goingMine(db, id, key) }, { 'Cache-Control': 'no-store' });
      if (!key) return json(req, res, 400, { error: 'Your browser blocked this. Try again.' });
      if (t.date < D.todayIso()) return json(req, res, 400, { error: 'This tournament has already been played.' });
      if (limitedBy(joinHits, clientIp(req) + ':going', 40, 3_600_000)) return json(req, res, 429, { error: 'Too many taps from here. Try again later.' });
      const b = (await readJson(req, 500)) || {};
      return json(req, res, 200, { count: D.setGoing(db, id, key, !!b.going), mine: !!b.going }, { 'Cache-Control': 'no-store' });
    }
    // Every tournament flyer is served from our own address (/flyer/<id>), so people who open it see
    // billiardactiontime.com. Flyers are stored in our database: uploaded ones, and copies of the flyer a
    // listing links to (fetched once from that listing's own stored link, never a link from the request).
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/flyer\/(\d+)(?:\.jpg)?$/))) {
      const t = D.getTournament(db, Number(x[1]));
      if (!t) return send(req, res, 404, 'No flyer', { 'Content-Type': 'text/plain' });
      if (t.hasFlyer) {
        const mm = (D.getFlyer(db, t.id) || '').match(/^data:(image\/[a-z]+);base64,(.+)$/);
        if (mm) return send(req, res, 200, Buffer.from(mm[2], 'base64'), { 'Content-Type': mm[1], 'Cache-Control': 'public, max-age=86400' });
      }
      const src = SEO.flyerSrc(t);
      if (!src) return send(req, res, 404, 'No flyer', { 'Content-Type': 'text/plain' });
      const hit = await copyFlyer(t.id, src);
      if (!hit) return send(req, res, 404, 'No flyer', { 'Content-Type': 'text/plain' });
      return send(req, res, 200, hit.buf, { 'Content-Type': hit.type, 'Cache-Control': 'public, max-age=604800', 'Content-Disposition': `inline; filename="billiard-action-time-flyer-${t.id}.${hit.type.split('/')[1].replace('jpeg', 'jpg')}"` });
    }
    if (m === 'GET' && (x = p.match(/^\/api\/tournaments\/(\d+)\/flyer$/))) {
      const data = D.getFlyer(db, Number(x[1]));
      const mm = data && data.match(/^data:(image\/[a-z]+);base64,(.+)$/);
      if (!mm) return json(req, res, 404, { error: 'No flyer' });
      return send(req, res, 200, Buffer.from(mm[2], 'base64'), { 'Content-Type': mm[1], 'Cache-Control': 'public, max-age=3600' });
    }
    // Owner rule (Dec 2026): nobody posts tournaments on their own. Requests go by email to billiardactiontime@gmail.com.
    if (m === 'POST' && p === '/api/tournaments') {
      if (!tokenOk(req, cfg.adminToken)) return json(req, res, 403, { error: 'To get a tournament posted, email the details to billiardactiontime@gmail.com.' });
      if (limited(clientIp(req))) return json(req, res, 429, { error: 'Too many submissions. Try again in an hour.' });
      const body = await readJson(req);
      const v = validateSubmission(body);
      if (v.error) return json(req, res, 400, { error: v.error });
      // "Repeats weekly": one pending listing per week (up to 12 more), so each date gets its own page.
      const repeat = Math.max(0, Math.min(11, Number.parseInt(body?.repeatWeeks, 10) || 0));
      const ids = [];
      for (let k = 0; k <= repeat; k++) {
        const date = new Date(Date.parse(v.value.date + 'T00:00:00Z') + k * 7 * 864e5).toISOString().slice(0, 10);
        ids.push(D.createLocalTournament(db, { ...v.value, date }, v.flyer));
      }
      for (const id of ids) D.setStatus(db, id, 'published', 1);   // only the owner can post, so it goes live right away
      setImmediate(() => geocodePending(db, cfg, { fetchFn, log }).catch(() => {}));
      return json(req, res, 201, { id: ids[0], ids, count: ids.length, status: 'published' });
    }

    if (m === 'POST' && p === '/api/hooks/tournaments') {
      if (!tokenOk(req, cfg.webhookSecret)) return json(req, res, 401, { error: 'Invalid webhook secret' });
      const body = await readJson(req, 5_000_000);
      const records = Array.isArray(body) ? body : Array.isArray(body?.tournaments) ? body.tournaments : body ? [body] : [];
      const { counts, skips } = ingest(db, cfg, records);
      setImmediate(() => geocodePending(db, cfg, { fetchFn, log }).catch(() => {}));
      return json(req, res, 200, { ...counts, reasons: [...new Set(skips)] });
    }

    // ---- Live / Calcutta auctions ----
    if (m === 'GET' && p === '/api/auctions') return json(req, res, 200, { auctions: A.listedAuctions(db) }, { 'Cache-Control': 'no-cache' });
    if (m === 'POST' && p === '/api/auctions') return json(req, res, 410, { error: 'Calcutta auctions have been retired.' });
    if (false) {
      if (limited(clientIp(req) + ':auction')) return json(req, res, 429, { error: 'Too many auctions created. Try again in an hour.' });
      const v = A.validateAuction(await readJson(req, 50_000));
      if (v.error) return json(req, res, 400, { error: v.error });
      return json(req, res, 201, A.createAuction(db, v.value));
    }
    if ((x = p.match(/^\/api\/auctions\/([A-Za-z0-9]{4,10})(\/[a-z]+)?$/))) {
      let a = A.getAuction(db, x[1]);
      if (!a || (a.status === 'archived' && !tokenOk(req, cfg.adminToken))) return json(req, res, 404, { error: 'Auction not found. Check the code.' });
      a = A.tick(db, a);
      const rest = x[2] || '';
      const host = A.isHost(a, req.headers['x-host-key']);
      const you = A.bidderFor(db, a, req.headers['x-bidder']);
      if (m === 'GET' && rest === '') {
        const since = Number(url.searchParams.get('rev'));
        if (since && since === a.rev) return json(req, res, 200, { rev: a.rev, serverNow: Date.now(), unchanged: true }, { 'Cache-Control': 'no-store' });
        return json(req, res, 200, A.roomState(db, a, { you, host }), { 'Cache-Control': 'no-store' });
      }
      if (m === 'POST' && rest === '/join') {
        if (limitedBy(joinHits, clientIp(req), 40, 3_600_000)) return json(req, res, 429, { error: 'Too many joins. Try again later.' });
        const r = A.join(db, a, ((await readJson(req, 2000)) || {}).name);
        return json(req, res, r.status, r.error ? { error: r.error } : r);
      }
      if (m === 'POST' && rest === '/bid') {
        if (!you) return json(req, res, 401, { error: 'Join the auction to bid' });
        if (limitedBy(fastHits, 'b' + you.id, 6, 2000)) return json(req, res, 429, { error: 'Slow down a little' });
        const b = (await readJson(req, 2000)) || {};
        const r = A.placeBid(db, a, you, Number(b.itemId), b.amount);
        return json(req, res, r.status, r.error ? { error: r.error } : r);
      }
      if (m === 'POST' && rest === '/chat') {
        if (!you && !host) return json(req, res, 401, { error: 'Join the auction to chat' });
        if (limitedBy(fastHits, 'c' + (host ? 'h' + a.id : you.id), 3, 5000)) return json(req, res, 429, { error: 'Slow down a little' });
        const r = A.postChat(db, a, host ? 'Host' : you.name, host, ((await readJson(req, 2000)) || {}).text);
        return json(req, res, r.status, r.error ? { error: r.error } : r);
      }
      if (m === 'POST' && rest === '/host') {
        if (!host) return json(req, res, 403, { error: 'Only the host can do that' });
        const b = (await readJson(req, 50_000)) || {};
        const r = A.hostAction(db, a, String(b.action || ''), b);
        log(`auction ${a.code} host ${String(b.action || '').slice(0, 20)}: ${r.error || 'ok'}`);
        return json(req, res, r.error ? 400 : 200, r);
      }
      return json(req, res, 404, { error: 'Not found' });
    }

    // ---- Money Matches ----
    if (m === 'GET' && p === '/api/money-matches') {
      const { upcoming, results } = MM.listPublic(db);
      return json(req, res, 200, { upcoming, results: results.slice(0, 100), spotlight: MM.spotlight(db) }, { 'Cache-Control': 'no-cache' });
    }
    if (m === 'POST' && p === '/api/money-matches/scan') {
      if (!cfg.anthropicKey) return json(req, res, 501, { error: 'Flyer reading is not set up on this site' });
      if (limited(clientIp(req) + ':scan')) return json(req, res, 429, { error: 'Too many flyers. Try again in an hour.' });
      const b = await readJson(req);
      if (!b || typeof b.image !== 'string' || b.image.length > 2_800_000) return json(req, res, 400, { error: 'Send a flyer image' });
      try { return json(req, res, 200, { fields: await readMoneyFlyer(b.image, cfg, { fetchFn }) }); }
      catch (e) { return json(req, res, 502, { error: e.message }); }
    }
    if (m === 'POST' && p === '/api/money-matches') return json(req, res, 410, { error: 'Money Matches have been retired.' });
    if (false) {
      const isAdmin = tokenOk(req, cfg.adminToken);
      if (!isAdmin && limitedBy(joinHits, clientIp(req) + ':mmpost', 5, 3_600_000)) return json(req, res, 429, { error: 'Too many posts. Try again in an hour.' });
      const v = MM.validate(await readJson(req, 3_500_000));
      if (v.error) return json(req, res, 400, { error: v.error });
      const id = MM.create(db, v.value, v.flyer, { status: isAdmin ? 'published' : 'pending' });
      log(`money match ${id} posted${isAdmin ? ' by admin' : ' (pending review)'}`);
      const mm = MM.get(db, id);
      return json(req, res, 201, { id, status: mm.status, path: mm.path });
    }
    if ((x = p.match(/^\/api\/money-matches\/(\d+)(\/[a-z]+)?$/))) {
      const id = Number(x[1]), rest = x[2] || '';
      const isAdmin = tokenOk(req, cfg.adminToken);
      const mm = MM.get(db, id, { admin: isAdmin });
      if (!mm || (mm.status !== 'published' && !isAdmin)) return json(req, res, 404, { error: 'Match not found' });
      const voter = clean(req.headers['x-voter']).slice(0, 64);
      const key = voter.length >= 16 ? MM.voterKey(voter, cfg.adminToken || 'bat') : null;
      if (m === 'GET' && rest === '') return json(req, res, 200, { match: mm, tally: MM.tally(db, id), myPick: MM.myPick(db, id, key), comments: MM.listComments(db, id), stakes: MM.linkedStakes(db, id) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && rest === '/vote') {
        if (!key) return json(req, res, 400, { error: 'Your browser blocked voting. Try again.' });
        if (limitedBy(joinHits, clientIp(req) + ':mmvote', 60, 3_600_000)) return json(req, res, 429, { error: 'Too many votes from here. Try again later.' });
        const b = (await readJson(req, 2000)) || {};
        const r = MM.vote(db, id, key, Number(b.pick));
        return json(req, res, r.status, r.error ? { error: r.error } : { ok: true, tally: MM.tally(db, id), myPick: Number(b.pick) });
      }
      if (m === 'POST' && rest === '/comment') {
        if (limitedBy(joinHits, clientIp(req) + ':mmcomment', 30, 3_600_000)) return json(req, res, 429, { error: 'Too many comments. Try again later.' });
        if (limitedBy(fastHits, clientIp(req) + ':mmc', 1, 5000)) return json(req, res, 429, { error: 'Slow down a little' });
        const r = MM.addComment(db, id, await readJson(req, 4000));
        return json(req, res, r.status, r.error ? { error: r.error } : { ok: true, comments: MM.listComments(db, id) });
      }
      return json(req, res, 404, { error: 'Not found' });
    }
    if (m === 'POST' && (x = p.match(/^\/api\/money-matches\/(\d+)\/comments\/(\d+)\/delete$/))) {
      if (!tokenOk(req, cfg.adminToken)) return json(req, res, 403, { error: 'Only the site admin can delete comments' });
      return json(req, res, 200, { ok: MM.deleteComment(db, Number(x[1]), Number(x[2])), comments: MM.listComments(db, Number(x[1])) });
    }

    // ---- Match Finder ----
    if (m === 'GET' && p === '/api/matches') return json(req, res, 200, { posts: M.listOpen(db) }, { 'Cache-Control': 'no-store' });
    if (m === 'POST' && p === '/api/matches') return json(req, res, 410, { error: 'Match Finder has been retired.' });
    if (false) {
      if (limitedBy(joinHits, clientIp(req) + ':match', 6, 3_600_000)) return json(req, res, 429, { error: 'Too many posts. Try again in an hour.' });
      const v = M.validatePost(await readJson(req, 10_000));
      if (v.error) return json(req, res, 400, { error: v.error });
      return json(req, res, 201, M.createPost(db, v.value));
    }
    if (m === 'POST' && (x = p.match(/^\/api\/matches\/(\d+)\/comments\/(\d+)\/delete$/))) {
      const id = Number(x[1]);
      if (!tokenOk(req, cfg.adminToken)) return json(req, res, 403, { error: 'Only the site admin can delete comments' });
      return json(req, res, 200, { ok: M.deleteComment(db, id, Number(x[2])), comments: M.listComments(db, id) });
    }
    if ((x = p.match(/^\/api\/matches\/(\d+)(\/[a-z]+)?$/))) {
      const id = Number(x[1]), rest = x[2] || '';
      const mine = tokenOk(req, cfg.adminToken) || M.canManage(db, id, req.headers['x-manage-key']);
      if (m === 'GET' && rest === '') {
        const post = M.getPost(db, id, { withReplies: mine });
        if (!post || (post.status === 'archived' && !mine)) return json(req, res, 404, { error: 'This post was deleted' });
        return json(req, res, 200, { ...post, comments: M.listComments(db, id), canManage: mine }, { 'Cache-Control': 'no-store' });
      }
      if (m === 'POST' && rest === '/reply') {
        if (limitedBy(joinHits, clientIp(req) + ':mreply', 20, 3_600_000)) return json(req, res, 429, { error: 'Too many replies. Try again later.' });
        const r = M.reply(db, id, await readJson(req, 4000));
        return json(req, res, r.status, r.error ? { error: r.error } : r);
      }
      if (m === 'POST' && rest === '/comment') {
        if (limitedBy(joinHits, clientIp(req) + ':mcomment', 30, 3_600_000)) return json(req, res, 429, { error: 'Too many comments. Try again later.' });
        if (limitedBy(fastHits, clientIp(req) + ':mc', 1, 5000)) return json(req, res, 429, { error: 'Slow down a little' });
        const r = M.addComment(db, id, await readJson(req, 4000));
        return json(req, res, r.status, r.error ? { error: r.error } : { ok: true, id: r.id, comments: M.listComments(db, id) });
      }
      if (m === 'POST' && rest === '/delete') {
        if (!mine) return json(req, res, 403, { error: 'Only the person who posted can delete this' });
        const by = tokenOk(req, cfg.adminToken) ? 'admin' : 'poster';
        const ok = M.archive(db, id, by);
        log(`match post ${id} deleted by ${by}`);
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Already deleted' });
      }
      if (m === 'POST' && (rest === '/close' || rest === '/reopen')) {
        if (!mine) return json(req, res, 403, { error: 'Only the person who posted can change this' });
        return json(req, res, 200, { ok: M.setStatus(db, id, rest === '/close' ? 'closed' : 'open') });
      }
      return json(req, res, 404, { error: 'Not found' });
    }

    // ---- Staking Board ----
    // ---- Tournament Results: public list + submission form (results show after admin approval) ----
    if (m === 'GET' && p === '/api/tournament-results') {
      // Count which state's results a person looks at (first page of a list only, not "load more"; bots left out).
      try {
        const st = String(url.searchParams.get('state') || '').toUpperCase();
        const code = st ? (STATE_NAMES[st] ? st : null) : 'ALL';
        if (code && !Number(url.searchParams.get('offset') || 0) && !isBot(req.headers['user-agent']) && !tokenOk(req, cfg.adminToken)) {
          const day = D.todayIso(), k = day + '|' + visitorId(req, day) + '|' + code, had = pendingResultsStates.get(k);
          if (had) had[3]++; else if (pendingResultsStates.size < 50_000) pendingResultsStates.set(k, [day, visitorId(req, day), code, 1]);
        }
      } catch {}
      return json(req, res, 200, TR.listMonth(db, { month: url.searchParams.get('month'), state: url.searchParams.get('state'), offset: url.searchParams.get('offset'), limit: url.searchParams.get('limit') }), { 'Cache-Control': 'no-cache' });
    }
    if (m === 'POST' && p === '/api/tournament-results') {
      if (limitedBy(fastHits, clientIp(req) + ':tres', 10, 3_600_000)) return json(req, res, 429, { error: 'Too many submissions. Try again in an hour.' });
      const body = await readJson(req, 3_000_000);
      if (body && String(body.website || '').trim()) { log('tournament result: honeypot filled, dropped'); return json(req, res, 201, { id: 0, status: 'pending' }); }   // spam bot
      const v = TR.validateResult(body);
      if (v.error) return json(req, res, 400, { error: v.error });
      const id = TR.createResult(db, v.value);
      log(`tournament result ${id} submitted for review`);
      return json(req, res, 201, { id, status: 'pending' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tournament-results\/photo\/(\d+)\.img$/))) {
      const ph = String(TR.getPhoto(db, Number(x[1]), { admin: tokenOk(req, cfg.adminToken) }) || '').match(/^data:(image\/[a-z]+);base64,(.+)$/);
      if (!ph) return send(req, res, 404, 'No photo', { 'Content-Type': 'text/plain' });
      return send(req, res, 200, Buffer.from(ph[2], 'base64'), { 'Content-Type': ph[1], 'Cache-Control': 'private, max-age=3600' });
    }
    // The Staking Board was replaced by Tournament Results (Dec 2026): no new staking posts.
    if (m === 'GET' && p === '/api/stakes') return json(req, res, 200, S.listBoard(db), { 'Cache-Control': 'no-cache' });
    if (m === 'POST' && p === '/api/stakes') {
      return json(req, res, 410, { error: 'The Staking Board has closed. Post tournament results instead.' });
      if (limited(clientIp(req) + ':stake')) return json(req, res, 429, { error: 'Too many posts. Try again in an hour.' });
      const v = S.validateStake(await readJson(req, 20_000));
      if (v.error) return json(req, res, 400, { error: v.error });
      const { id, key } = S.createStake(db, v.value);
      return json(req, res, 201, { id, manageKey: key, status: 'pending' });
    }
    if ((x = p.match(/^\/api\/stakes\/(\d+)(\/.*)?$/))) {
      const id = Number(x[1]), rest = x[2] || '';
      const canManage = tokenOk(req, cfg.adminToken) || S.manageKeyOk(db, id, req.headers['x-manage-key']);
      if (m === 'GET' && rest === '') {
        const st = S.getStake(db, id, { privateView: canManage });
        if (!st || (!canManage && !['open', 'settled'].includes(st.status))) return json(req, res, 404, { error: 'Match not found' });
        return json(req, res, 200, { ...st, canManage });
      }
      if (m === 'POST' && rest === '/pieces') {
        if (limited(clientIp(req) + ':piece')) return json(req, res, 429, { error: 'Too many claims. Try again in an hour.' });
        const r = S.claimPiece(db, id, await readJson(req, 5000));
        return json(req, res, r.status, r.error ? { error: r.error } : r);
      }
      if (!canManage) return json(req, res, 403, { error: 'Only the person who posted this match can change it' });
      if (m === 'POST' && rest === '/result') {
        const r = S.recordResult(db, id, await readJson(req, 5000));
        return json(req, res, r.error ? 400 : 200, r);
      }
      if (m === 'POST' && rest === '/allpaid') return json(req, res, S.markAllPaid(db, id) ? 200 : 404, { ok: true });
      if (m === 'POST' && (x = rest.match(/^\/pieces\/(\d+)\/(paid|unpaid|paidin|unpaidin|remove)$/))) {
        const pid = Number(x[1]);
        const ok = x[2] === 'remove' ? S.removePiece(db, id, pid)
          : x[2] === 'paidin' || x[2] === 'unpaidin' ? S.setPiecePaidIn(db, id, pid, x[2] === 'paidin')
          : S.setPiecePaid(db, id, pid, x[2] === 'paid');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Piece not found' });
      }
      return json(req, res, 404, { error: 'Not found' });
    }

    // Shot Line, open to everyone at its own page (not announced; only linked from the footer).
    if (SL.isPublicPath(p)) {
      if (m !== 'GET' && m !== 'HEAD') return json(req, res, 404, { error: 'Not found' });
      if (p === SL.PUBLIC_PREFIX) { res.writeHead(301, { Location: SL.PUBLIC_PREFIX + '/' + url.search, 'Cache-Control': 'public, max-age=86400' }); return res.end(); }
      const file = SL.resolveFile(p);
      if (!file) return json(req, res, 404, { error: 'Not found' });
      if (p === SL.PUBLIC_PREFIX + '/' || p === SL.PUBLIC_PREFIX + '/index.html') trackVisit(req, 'shot-line-app');
      return send(req, res, 200, fs.readFileSync(file), { 'Content-Type': SL.contentType(file), ...SL.publicHeaders(file) });
    }

    // Clears the tool session. Does not require the bearer: it only drops a cookie, it does not grant access.
    if (m === 'POST' && p === '/api/admin/logout') {
      try { SL.endSession(db); } catch { /* still tell the browser to drop the cookie */ }
      return json(req, res, 200, { ok: true }, { 'Cache-Control': 'no-store', 'Set-Cookie': SL.clearCookie({ secure: cfg.publicUrl.startsWith('https://') }) });
    }

    if (p.startsWith('/api/admin/')) {
      admin(req);
      // Lets the dashboard link open the tool: the browser will send this cookie on /admin/shotline only.
      if (cfg.adminToken) res.setHeader('Set-Cookie', SL.sessionCookie(db, cfg.adminToken, { secure: cfg.publicUrl.startsWith('https://') }));
      if (m === 'GET' && p === '/api/admin/auctions') return json(req, res, 200, { auctions: A.allAuctions(db) });
      if ((x = p.match(/^\/api\/admin\/auctions\/([A-Za-z0-9]{4,10})\/(delete|restore|purge)$/)) && m === 'POST') {
        const a = A.getAuction(db, x[1]);
        if (!a) return json(req, res, 404, { error: 'Auction not found' });
        const ok = x[2] === 'delete' ? !A.hostAction(db, a, 'delete').error : x[2] === 'restore' ? A.restoreAuction(db, a) : A.purgeAuction(db, a);
        log(`auction ${a.code} ${x[2]} by admin: ${ok ? 'ok' : 'failed'}`);
        return json(req, res, ok ? 200 : 400, ok ? { ok: true } : { error: 'Could not do that' });
      }
      if (m === 'GET' && p === '/api/admin/money-matches') return json(req, res, 200, { matches: MM.adminList(db) });
      if ((x = p.match(/^\/api\/admin\/money-matches\/(\d+)$/)) && m === 'PUT') {
        const v = MM.validate(await readJson(req, 3_500_000));
        if (v.error) return json(req, res, 400, { error: v.error });
        return MM.update(db, Number(x[1]), v.value, v.flyer) ? json(req, res, 200, { ok: true, match: MM.get(db, Number(x[1])) }) : json(req, res, 404, { error: 'Match not found' });
      }
      if ((x = p.match(/^\/api\/admin\/money-matches\/(\d+)\/(publish|feature|unfeature|result|archive|repost|purge)$/)) && m === 'POST') {
        const id = Number(x[1]), act = x[2];
        const r = act === 'publish' ? MM.publish(db, id) : act === 'feature' ? MM.setFeatured(db, id, true) : act === 'unfeature' ? MM.setFeatured(db, id, false)
          : act === 'result' ? MM.setResult(db, id, (await readJson(req, 2000)) || {}) : act === 'archive' ? MM.archive(db, id) : act === 'repost' ? MM.repost(db, id) : MM.purge(db, id);
        if (r && r.error) return json(req, res, 400, { error: r.error });
        log(`money match ${id} ${act} by admin: ${r ? 'ok' : 'failed'}`);
        return json(req, res, r ? 200 : 400, r ? { ok: true } : { error: 'Could not do that' });
      }
      if (m === 'GET' && p === '/api/admin/matches') return json(req, res, 200, { posts: M.adminList(db) });
      if ((x = p.match(/^\/api\/admin\/matches\/(\d+)\/(archive|repost|purge)$/)) && m === 'POST') {
        const id = Number(x[1]);
        const ok = x[2] === 'archive' ? M.archive(db, id, 'admin') : x[2] === 'repost' ? M.repost(db, id) : M.purge(db, id);
        log(`match post ${x[1]} ${x[2]} by admin`);
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Post not found' });
      }
      if (m === 'GET' && p === '/api/admin/stakes/all') return json(req, res, 200, S.adminStakes(db));
      if ((x = p.match(/^\/api\/admin\/stakes\/(\d+)\/(archive|repost|purge)$/)) && m === 'POST') {
        const sid = Number(x[1]);
        const ok = x[2] === 'archive' ? S.archiveStake(db, sid) : x[2] === 'repost' ? S.repostStake(db, sid) : S.purgeStake(db, sid);
        log(`stake ${sid} ${x[2]} by admin: ${ok ? 'ok' : 'not found'}`);
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Post not found' });
      }
      if (m === 'GET' && p === '/api/admin/tournament-results') return json(req, res, 200, TR.adminList(db), { 'Cache-Control': 'no-store' });
      if (m === 'GET' && (x = p.match(/^\/api\/admin\/tournament-results\/(\d+)\/photo$/))) return json(req, res, 200, { photo: TR.getPhoto(db, Number(x[1]), { admin: true }) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && (x = p.match(/^\/api\/admin\/tournament-results\/(\d+)\/(approve|hide|delete)$/))) {
        if (!TR.adminAction(db, Number(x[1]), x[2])) return json(req, res, 404, { error: 'Result not found' });
        return json(req, res, 200, { ok: true });
      }
      if (m === 'GET' && p === '/api/admin/stakes/pending') return json(req, res, 200, { stakes: S.listPendingStakes(db) });
      if ((x = p.match(/^\/api\/admin\/stakes\/(\d+)\/(approve|reject)$/)) && m === 'POST') {
        const ok = S.setStakeStatus(db, Number(x[1]), x[2] === 'approve' ? 'open' : 'rejected');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Match not found' });
      }
      if (m === 'GET' && p === '/api/admin/activity') return json(req, res, 200, activityPayload(), { 'Cache-Control': 'no-store' });
      if (m === 'GET' && p === '/api/admin/summary') return json(req, res, 200, D.summary(db));
      if (m === 'GET' && p === '/api/admin/promotions') return json(req, res, 200, { promotions: D.listPromotions(db) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && p === '/api/admin/promotions') {
        const b = (await readJson(req, 4000)) || {};
        const ref = SEO.tournamentRef(db, b.ref ?? b.id);
        if (!ref) return json(req, res, 404, { error: 'No listed tournament matches that link or id.' });
        const days = Math.max(1, Math.min(120, Number(b.days) || 30));
        const targets = b.series ? SEO.seriesWithin(db, ref.t, days) : [ref.t];
        if (!targets.length) return json(req, res, 400, { error: 'That tournament has already been played.' });
        for (const x of targets) D.setPromotion(db, x.id, b.series ? x.date : (b.until && /^\d{4}-\d{2}-\d{2}$/.test(b.until) ? b.until : x.date), String(b.note || '').slice(0, 200));
        SEO.invalidate();
        return json(req, res, 200, { ok: true, featured: targets.map(x => ({ id: x.id, name: x.name, date: x.date })) });
      }
      if (m === 'POST' && p === '/api/admin/promotions/remove') {
        const b = (await readJson(req, 500)) || {}; D.removePromotion(db, Number(b.id)); SEO.invalidate();
        return json(req, res, 200, { ok: true });
      }
      if (m === 'GET' && p === '/api/admin/watch-parties') return json(req, res, 200, { parties: D.listWatchParties(db) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && (x = p.match(/^\/api\/admin\/watch-parties\/(\d+)\/(approve|hide)$/))) {
        const ok = D.setWatchPartyStatus(db, x[1], x[2] === 'approve' ? 'approved' : 'hidden');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Not found' });
      }
      if (m === 'GET' && p === '/api/admin/practice-links') {
        const links = PP.listLinks(db).map(l => ({ ...l, url: PP.linkUrl(cfg.publicUrl, l.token), token: undefined }));
        if (!ppPdf) ppPdf = PP.loadPdf(ppFile, cfg.practicePdfKey);
        return json(req, res, 200, { stats: PP.stats(db), links, emailOn: !!ppMailer, pdfReady: !!ppPdf }, { 'Cache-Control': 'no-store' });
      }
      if (m === 'POST' && p === '/api/admin/practice-links/owner') {
        const made = PP.makeOwnerLinks(db, cfg.publicUrl);
        log(`practice program: ${made.length} owner links made`);
        return json(req, res, 200, { made }, { 'Cache-Control': 'no-store' });
      }
      if (m === 'GET' && p === '/api/admin/yir') {
        flushPageviews();
        // page: '=' + path for one page only, '!' + path for every page except it
        const clicks = (sponsor, page = '') => {
          const pf = page[0] === '=' ? ' AND page = ?' : page[0] === '!' ? ' AND page != ?' : '';
          const q = (from) => db.prepare('SELECT COALESCE(SUM(clicks),0) clicks, COUNT(DISTINCT day || visitor) people FROM sponsor_clicks WHERE sponsor = ? AND day >= ?' + pf).get(sponsor, from, ...(pf ? [page.slice(1)] : []));
          const ago = n => { const d = new Date(D.todayIso() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
          const out = { today: q(D.todayIso()), week: q(ago(6)), month: q(ago(29)), allTime: q('0000') };
          out.byPage = db.prepare('SELECT page, SUM(clicks) clicks FROM sponsor_clicks WHERE sponsor = ? GROUP BY page ORDER BY clicks DESC LIMIT 40').all(sponsor);
          return out;
        };
        const opens = db.prepare(`SELECT kind, sent, SUM(opens) opens, COUNT(DISTINCT visitor || day) people FROM email_opens GROUP BY kind, sent ORDER BY sent DESC, kind LIMIT 60`).all();
        const salesViews = db.prepare(`SELECT COALESCE(SUM(views),0) views, COUNT(*) visitors FROM page_time WHERE page LIKE '/year-in-review%'`).get();
        return json(req, res, 200, { ready: yirReady(), pdfReady: !!(yirPdf || (yirPdf = PP.loadPdf(yirFile, cfg.yirPdfKey))), emailOn: !!ppMailer,
          stats: Y.orderStats(db), orders: Y.listOrders(db), banner: clicks('yir-banner'), bannerHome: clicks('yir-banner', '=/'), bannerOther: clicks('yir-banner', '!/'), email: clicks('yir-email'), social: clicks('yir-social'), popup: { shown: clicks('yir-popup-view'), clicked: clicks('yir-popup'), closed: clicks('yir-popup-close') }, opens, salesViews }, { 'Cache-Control': 'no-store' });
      }
      // Fan vote results for the admin page: totals and every vote with its date and time (no personal info).
      if (m === 'GET' && p === '/api/admin/polls') {
        return json(req, res, 200, { polls: Object.entries(POLL.POLLS).map(([id, q]) => ({ id, question: q.question, ...POLL.pollState(db, id, null),
          votes: db.prepare('SELECT choice, created_at AS at FROM poll_votes WHERE poll = ? ORDER BY created_at DESC LIMIT 5000').all(id) })) }, { 'Cache-Control': 'no-store' });
      }
      if (m === 'GET' && p === '/api/admin/page-views') {
        flushPageviews();
        const ago = n => { const d = new Date(D.todayIso() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
        const rows = db.prepare(`SELECT page, SUM(views) views, COUNT(*) visitors,
          SUM(CASE WHEN day >= ? THEN views ELSE 0 END) week, SUM(CASE WHEN day = ? THEN views ELSE 0 END) today
          FROM page_time WHERE day >= ? GROUP BY page ORDER BY views DESC LIMIT 1000`).all(ago(6), D.todayIso(), ago(29));
        const since = db.prepare('SELECT MIN(day) d FROM page_time').get().d || null;
        return json(req, res, 200, { pages: rows, since }, { 'Cache-Control': 'no-store' });
      }
      if (m === 'GET' && p === '/api/admin/going') return json(req, res, 200, { top: D.goingTop(db) }, { 'Cache-Control': 'no-store' });
      if (m === 'GET' && p === '/api/admin/pageviews') {
        flushPageviews();
        const traffic = D.visitBreakdown(db);
        traffic.resultsPage = D.resultsPageStats(db);
        traffic.siteSearch = D.siteSearchStats(db);
        traffic.siteSearch.daily = D.siteSearchInsights(db, 30).daily;
        traffic.resultsPage.picks = traffic.resultsPage.picks.map(r => ({ ...r, name: r.state === 'ALL' ? 'All states (no state picked)' : (STATE_NAMES[r.state] || r.state) }));
        traffic.pages = traffic.pages.map(r => ({ ...r, label: PAGES[r.page] || r.page }));
        if (traffic.unknown) for (const k of ['nojsPages', 'realPages']) traffic.unknown[k] = traffic.unknown[k].map(r => ({ ...r, name: PAGES[r.name] || r.name }));
        return json(req, res, 200, { ...D.pageviewCounts(db), traffic, sponsorClicks: D.sponsorClickStats(db), shotLine: D.shotLineStats(db), engage: D.engagementStats(db), geo: { ...D.visitGeoStats(db), ready: !!geo?.ready?.() } });
      }
      if (m === 'POST' && p === '/api/admin/shotline-invites/remove') {
        const b = (await readJson(req)) || {};
        const ok = D.removeShotLineInvite(db, clean(b.email).toLowerCase());
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Not on the list' });
      }
      if (m === 'GET' && p === '/api/admin/subscribers') return json(req, res, 200, { subscribers: D.listSubscribers(db) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && p === '/api/admin/subscribers/remove') {
        const b = (await readJson(req)) || {};
        const ok = D.removeSubscriber(db, b.email);
        if (ok) log('subscriber removed by admin');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'That email is not on the list' });
      }
      if (m === 'GET' && p === '/api/admin/phones') return json(req, res, 200, { phones: D.listPhones(db) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && p === '/api/admin/phones/remove') {
        const b = (await readJson(req)) || {};
        const ok = D.removePhone(db, b.id);
        if (ok) log('phone number removed by admin');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'That number is not on the list' });
      }
      if (m === 'GET' && p === '/api/admin/mail-addresses') return json(req, res, 200, { addresses: D.listMailAddresses(db) }, { 'Cache-Control': 'no-store' });
      if (m === 'POST' && p === '/api/admin/mail-addresses/remove') {
        const b = (await readJson(req)) || {};
        const ok = D.removeMailAddress(db, b.id);
        if (ok) log('mailing address removed by admin');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'That address is not on the list' });
      }
      if (m === 'GET' && p === '/api/admin/newsletter') { SEO.ensureFooter(db); return json(req, res, 200, buildNewsletter(db, cfg), { 'Cache-Control': 'no-store' }); }
      if (m === 'GET' && p === '/api/admin/pending') return json(req, res, 200, { tournaments: D.listPending(db) });
      if (m === 'POST' && p === '/api/admin/sync') return json(req, res, 200, await syncNow());
      if ((x = p.match(/^\/api\/admin\/(claims|reports)\/(\d+)\/done$/)) && m === 'POST') return json(req, res, 200, { ok: D.resolveItem(db, x[1], Number(x[2])) });
      if ((x = p.match(/^\/api\/admin\/tournaments\/(\d+)\/(approve|reject)$/)) && m === 'POST') {
        const ok = x[2] === 'approve' ? D.setStatus(db, Number(x[1]), 'published', 1) : D.setStatus(db, Number(x[1]), 'rejected');
        return json(req, res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Tournament not found' });
      }
      if ((x = p.match(/^\/api\/admin\/tournaments\/(\d+)$/)) && m === 'PATCH') {
        const b = await readJson(req), patch = {};
        if ('name' in b) patch.name = clean(b.name).slice(0, 120);
        if ('date' in b) { patch.date = parseDate(b.date); if (!patch.date) throw new HttpError(400, 'Invalid date'); }
        if ('time' in b) patch.time = parseTime(b.time);
        if ('game' in b && GAMES.includes(b.game)) patch.game = b.game;
        if ('entry' in b) patch.entry = parseMoney(b.entry);
        if ('added' in b) patch.added = parseMoney(b.added);
        if ('race' in b) patch.race = clean(b.race).slice(0, 40) || null;
        if ('format' in b) patch.format = clean(b.format).slice(0, 60) || null;
        if ('notes' in b) patch.notes = clean(b.notes).slice(0, 1000) || null;
        return D.editTournament(db, Number(x[1]), patch) ? json(req, res, 200, { ok: true }) : json(req, res, 404, { error: 'Tournament not found' });
      }
      return json(req, res, 404, { error: 'Not found' });
    }

    // ---- share cards (see sharecard.js): og.png = link-preview size, square = posts, story = TikTok/Stories ----
    const host = (() => { try { return new URL(cfg.publicUrl).host; } catch { return 'billiardactiontime.com'; } })();
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/og\/list\/(tonight|weekend|big)\/\d{4}-\d{2}-\d{2}(?:\/([a-z-]{2,40}))?\.png$/))) {
      const txt = SEO.listCardText(db, x[1], x[2]);
      if (!txt) return send(req, res, 404, cachedCard('site', () => renderSiteShareCard(host)), { 'Content-Type': 'image/png' });
      const png = cachedCard(`list|${txt.headline}|${txt.sub}`, () => renderHeadlineCard(txt.headline, txt.sub, host));
      return send(req, res, 200, png, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/og\/(guides|trick-shots)\/([a-z0-9-]{2,80})\.png$/))) {
      const item = x[1] === 'guides' ? GU.GUIDES.find(g => g.slug === x[2]) : TS.SHOTS.find(t => t.slug === x[2]);
      if (!item) return send(req, res, 404, cachedCard('site', () => renderSiteShareCard(host)), { 'Content-Type': 'image/png' });
      const title = item.title.replace(/\s*\(.*?\)\s*$/, '').split(':')[0].length > 18 ? item.title.split(':')[0] : item.title.replace(/\s*\(.*?\)\s*$/, '');
      const png = cachedCard(`page|${x[1]}|${x[2]}`, () => renderHeadlineCard(title, x[1] === 'guides' ? 'Free pool guide' : 'Pool trick shot · step by step', host));
      return send(req, res, 200, png, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/og\/gear\/([a-z0-9-]{2,80})\.png$/))) {
      const g = x[1] === 'index' ? { title: 'Pool Gear Guide' } : GR.BUYING.find(b => b.slug === x[1]);
      if (!g) return send(req, res, 404, cachedCard('site', () => renderSiteShareCard(host)), { 'Content-Type': 'image/png' });
      const png = cachedCard(`page|gear|${x[1]}`, () => renderHeadlineCard(g.title.split(':')[0], x[1] === 'gifts-for-pool-players' ? '15 gift ideas, every budget' : 'What to buy and what to look for', host));
      return send(req, res, 200, png, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
    }
    if ((m === 'GET' || m === 'HEAD') && p === '/og.png') {
      return send(req, res, 200, cachedCard('site', () => renderSiteShareCard(host)), { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tournaments\/([a-z-]{2,40})\/calendar\.ics$/))) {
      const out = SEO.stateIcs(cfg, db, x[1]);
      if (!out) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return send(req, res, 200, out, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/embed\/venue\/(\d+)$/))) {
      const out = SEO.venueEmbed(cfg, db, Number(x[1]), url.searchParams.get('theme') === 'dark');
      const embedHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=1800', 'X-Frame-Options': null, 'X-Robots-Tag': 'noindex',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; frame-ancestors *; base-uri 'none'; form-action 'none'" };
      return send(req, res, out ? 200 : 404, out || 'Not found', embedHeaders);
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/venue\/(\d+)\/poster\/?$/))) {
      const out = SEO.venuePoster(cfg, db, Number(x[1]));
      if (!out) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      trackVisit(req, 'venue-poster');
      return send(req, res, 200, out, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'public, max-age=1800' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/venue\/(\d+)\/calendar\.ics$/))) {
      const out = SEO.venueIcs(cfg, db, Number(x[1]));
      if (!out) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return send(req, res, 200, out, { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/t\/(\d+)\/event\.ics$/))) {
      const t = D.getTournament(db, Number(x[1]));
      if (!t) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
      return send(req, res, 200, SEO.tournamentIcs(cfg, db, t), { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="tournament-${t.id}.ics"`, 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/t\/(\d+)\/(og|card-square|card-story)\.png$/))) {
      const t = D.getTournament(db, Number(x[1]));
      if (!t) return send(req, res, 404, cachedCard('site', () => renderSiteShareCard(host)), { 'Content-Type': 'image/png' });
      const format = { og: 'landscape', 'card-square': 'square', 'card-story': 'story' }[x[2]];
      const png = cachedCard(`${t.id}|${format}|${t.updatedAt}`, () => renderShareCard(t, format, host));
      const dl = url.searchParams.has('download') ? { 'Content-Disposition': `attachment; filename="billiard-action-time-${t.id}-${format}.png"` } : {};
      return send(req, res, 200, png, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600', ...dl });
    }
    // ---- search-engine pages (see seo.js) ----
    // ---- 2026 Year in Review store (see yearinreview.js, yirpages.js) ----
    // Launch deal: only for visitors who came through a ?deal=first20 link. null = no deal, { left } = open, { gone } = over.
    const yirDeal = u => String(u.searchParams.get('deal') || '').toLowerCase() !== Y.DEAL.code ? null : Y.dealOpen(db) ? { left: Y.dealLeft(db) } : { gone: true };
    if ((m === 'GET' || m === 'HEAD') && (p === Y.PATH || p === Y.PATH + '/')) {
      if (p !== Y.PATH) { res.writeHead(301, { Location: Y.PATH }); return res.end(); }
      SEO.ensureFooter(db); trackVisit(req, 'year-in-review');
      const deal = yirDeal(url);
      return send(req, res, 200, YP.salesPage(cfg, deal), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': deal ? 'no-store' : 'public, max-age=300' });
    }
    if ((m === 'GET' || m === 'HEAD') && p === Y.PATH + '/checkout') {
      SEO.ensureFooter(db); trackVisit(req, 'year-in-review');
      return send(req, res, 200, YP.checkoutPage(cfg, { canceled: url.searchParams.has('canceled'), ready: yirReady(), deal: yirDeal(url) }), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    }
    if (m === 'POST' && p === '/api/yir/order') {
      if (limitedBy(joinHits, clientIp(req) + ':yir', 20, 3_600_000)) return json(req, res, 429, { error: 'Too many tries. Please wait a bit and try again.' });
      const v = Y.validateOrder(await readJson(req, 5000));
      if (v.error) return json(req, res, 400, { error: 'Please fill in your email and full address (name, street, city, state and 5-digit ZIP).', missing: v.error });
      const id = Y.saveOrder(db, v.value);   // saved before payment, whatever happens next
      log(`year in review: order request #${id}`);
      if (!yirReady()) return json(req, res, 200, { saved: true, waiting: true });
      try { return json(req, res, 200, { url: await Y.startCheckout(db, fetchFn, cfg.stripeKey, cfg.publicUrl, Y.getOrder(db, id)) }); }
      catch (e) { console.warn('stripe checkout failed:', e.message); return json(req, res, 502, { error: 'Checkout is having trouble right now. Your details are saved; please try again in a minute.' }); }
    }
    if ((m === 'GET' || m === 'HEAD') && p === Y.PATH + '/thanks') {
      SEO.ensureFooter(db);
      const sid = url.searchParams.get('session_id') || '';
      const page = (st, h, msg) => send(req, res, st, YP.messagePage(cfg, h, msg), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      if (!yirReady() || !/^cs_\w+$/.test(sid)) return page(404, 'Order not found', 'We couldn’t find that order. If you paid, check your email for your download link, or write to <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.');
      let order = null;
      try { order = await yirPaid(await Y.getSession(fetchFn, cfg.stripeKey, sid)); } catch (e) { console.warn('stripe session check failed:', e.message); }
      if (!order) return page(402, 'Payment not finished yet', 'Stripe hasn’t confirmed this payment yet. Refresh this page in a minute. If you were charged and still see this, write to <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.');
      return send(req, res, 200, YP.thanksPage(cfg, order, Y.downloadUrl(cfg.publicUrl, order.token)), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex' });
    }
    if (m === 'POST' && p === '/api/stripe/webhook') {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 1_000_000) return send(req, res, 413, ''); chunks.push(c); }
      const raw = Buffer.concat(chunks);
      if (!Y.verifyWebhook(raw, req.headers['stripe-signature'], cfg.stripeWebhookSecret)) return send(req, res, 400, 'bad signature');
      let ev; try { ev = JSON.parse(raw.toString('utf8')); } catch { return send(req, res, 400, 'bad json'); }
      if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(ev.type)) { const o = await yirPaid(ev.data?.object); if (o) log(`year in review: order #${o.id} paid`); }
      return json(req, res, 200, { received: true });
    }
    if ((m === 'GET' || m === 'HEAD') && p === '/download/year-in-review') {
      const page = (st, h, msg) => send(req, res, st, YP.messagePage(cfg, h, msg), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      if (isBot(req.headers['user-agent']) || m === 'HEAD') return page(200, '2026 Year in Review', 'Open this link in your browser to download your copy.');
      if (!yirPdf) yirPdf = PP.loadPdf(yirFile, cfg.yirPdfKey);
      if (!yirPdf) return page(503, 'Almost ready', 'The download isn’t available for a moment. Please try your link again shortly; it still works.');
      const r = Y.useDownload(db, url.searchParams.get('t'));
      if (r.status === 'missing') return page(404, 'Link not found', 'This download link isn’t valid. Use the link from your email, or write to <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.');
      if (r.status === 'used') return page(410, 'All downloads used', `This link has been used ${Y.DOWNLOAD_LIMIT} times. Need another copy? Write to <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.`);
      log('year in review downloaded');
      return send(req, res, 200, yirPdf, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="Weekly-Rack-2026-Year-in-Review.pdf"', 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex' });
    }
    // Short links for social posts and bios: billiardactiontime.com/yir, or /yir/fb, /yir/ig, /yir/tt, /yir/yt, /yir/x, /yir/threads
    // so the admin can see which platform sends people. Counts the click, then opens the sales page.
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/yir(?:\/(fb|ig|tt|yt|x|threads))?\/?$/))) {
      const NAMES = { fb: 'facebook', ig: 'instagram', tt: 'tiktok', yt: 'youtube', x: 'x', threads: 'threads' };
      const src = NAMES[x[1]] || 'social';
      if (m === 'GET' && !isBot(req.headers['user-agent']) && !limitedBy(outHits, clientIp(req), 60, 3_600_000)) {
        try { const day = D.todayIso(); D.recordSponsorClick(db, { day, visitor: visitorId(req, day), sponsor: 'yir-social', page: src }); } catch {}
      }
      res.writeHead(302, { Location: `${Y.PATH}?utm_source=${src}&utm_medium=social&utm_campaign=yir2026`, 'Cache-Control': 'no-store' }); return res.end();
    }
    // Year in Review box in emails: counts the click, then opens the sales page.
    if (p.startsWith('/go/')) res.setHeader('X-Robots-Tag', 'noindex');   // click-counting redirects never belong in Google
    if ((m === 'GET' || m === 'HEAD') && p === '/go/yir') {
      const src = String(url.searchParams.get('src') || 'email').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'email';
      if (m === 'GET' && !isBot(req.headers['user-agent']) && !limitedBy(outHits, clientIp(req), 60, 3_600_000)) {
        try { const day = D.todayIso(); D.recordSponsorClick(db, { day, visitor: visitorId(req, day), sponsor: 'yir-email', page: src }); } catch {}
      }
      const dealQ = String(url.searchParams.get('deal') || '').toLowerCase() === Y.DEAL.code ? `deal=${Y.DEAL.code}&` : '';
      res.writeHead(302, { Location: `${Y.PATH}?${dealQ}utm_source=${encodeURIComponent(src)}&utm_medium=email&utm_campaign=yir2026`, 'Cache-Control': 'no-store' }); return res.end();
    }
    // Email open pixel: <img src="/e/o.gif?m=daily&d=2026-12-22">. Counts loads per email; picture-blocking mail apps don't count, and some
    // (like Apple Mail) load every picture, so this is a rough number.
    if ((m === 'GET' || m === 'HEAD') && p === '/e/o.gif') {
      if (m === 'GET') try {
        const kind = String(url.searchParams.get('m') || 'email').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30) || 'email';
        const sent = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('d') || '') ? url.searchParams.get('d') : '';
        const day = D.todayIso();
        if (!limitedBy(outHits, clientIp(req) + ':open', 200, 3_600_000))
          db.prepare('INSERT INTO email_opens (day, kind, sent, visitor) VALUES (?,?,?,?) ON CONFLICT(day, kind, sent, visitor) DO UPDATE SET opens = opens + 1').run(day, kind, sent, visitorId(req, day));
      } catch {}
      return send(req, res, 200, Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, no-cache, must-revalidate, private', 'X-Robots-Tag': 'noindex' });
    }
    if ((m === 'GET' || m === 'HEAD') && p === '/download/practice-program') {
      const page = (status, h1, msg) => send(req, res, status, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>30-Day Pool Practice Program</title><link rel="stylesheet" href="/styles.css"></head><body><main style="max-width:560px;margin:40px auto;padding:0 16px"><h1>${h1}</h1><p>${msg}</p><p><a class="btn btn-gold" href="/">Go to Billiard Action Time</a></p></main></body></html>`, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      if (isBot(req.headers['user-agent']) || m === 'HEAD') return page(200, '30-Day Pool Practice Program', 'Open this link in your browser to download your program.');
      if (!ppPdf) ppPdf = PP.loadPdf(ppFile, cfg.practicePdfKey);
      if (!ppPdf) return page(503, 'Almost ready', 'The download isn’t available for a moment. Please try your link again later; it still works.');
      const r = PP.useLink(db, url.searchParams.get('t'));
      if (r.status === 'missing') return page(404, 'Link not found', 'This download link isn’t valid. Check that you copied the whole link from your email, or email <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.');
      if (r.status === 'used') { log('practice program: used link tried again'); return page(410, 'This link was already used', 'Each 30-Day Practice Program link is a one-time download, and this one has been used. Lost your copy? Email <a href="mailto:billiardactiontime@gmail.com">billiardactiontime@gmail.com</a>.'); }
      if (r.row.downloads === 0) log('practice program downloaded');
      return send(req, res, 200, ppPdf, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="30-Day-Pool-Practice-Program.pdf"', 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex' });
    }
    const html = (status, body, extra = {}) => send(req, res, status, body, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...extra });
    const moved = to => { res.writeHead(301, { Location: to, 'Cache-Control': 'public, max-age=86400' }); res.end(); };
    const notFoundPage = () => { SEO.ensureFooter(db); return html(404, SEO.listingPage(db, cfg, []).replace('<h1>Pool Tournaments by State</h1>', `<h1>Page not found</h1><p>That page moved or never existed. Try a search, or jump to one of these:</p>
      <form action="/search" method="get" role="search" style="display:flex;max-width:460px;margin:12px 0"><input type="search" name="q" placeholder="Search city, room, game…" aria-label="Search tournaments" style="flex:1;min-width:0;padding:10px 12px;font-size:16px;border:1px solid var(--line);border-radius:8px 0 0 8px"><button type="submit" class="btn btn-blue" style="border-radius:0 8px 8px 0">Search</button></form>
      <div class="actbar"><a class="btn btn-gold" href="/tonight/">Tonight</a><a class="btn btn-out" href="/this-weekend/">This Weekend</a><a class="btn btn-out" href="/pool-halls/">Pool Halls</a><a class="btn btn-out" href="/guides/">Guides</a></div>`).replace('<meta name="robots"', '<meta name="x-ignore"').replace('</title>', '</title><meta name="robots" content="noindex">')); };
    // Links built from a missing value ("…/null", "…/undefined") were being crawled: send them to the page above.
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^(.*?)\/(?:null|undefined)\/?$/))) return moved(x[1] === '/tournament' ? '/tournaments/' : x[1] || '/');
    if ((m === 'GET' || m === 'HEAD') && (p === '/tournament' || p === '/tournament/')) return moved('/tournaments/');
    if ((m === 'GET' || m === 'HEAD') && (p === '/scan' || p === '/scan/')) return moved('/post');   // flyer scanner page retired (Dec 2026)
    // Match Finder, Calcutta auctions and Money Matches were retired (Dec 2026): send old links and search results home.
    if ((m === 'GET' || m === 'HEAD') && /^\/money-match(?:es)?(?:\/.*)?$/.test(p) && !/^\/money-match-flyer\//.test(p)) return moved('/');
    if ((m === 'GET' || m === 'HEAD') && /^\/(?:matches|auctions|match-finder|calcutta|calcuttas|calcutta-auctions?|match\/\d+|a\/[A-Za-z0-9]{4,10})\/?$/.test(p)) return moved('/');
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/gear\/([a-z0-9-]{3,60})\/?$/))) { SEO.ensureFooter(db); const out = GR.buyingPage(cfg, x[1]); if (!out) return notFoundPage(); trackVisit(req, 'gear'); return html(200, out); }
    if ((m === 'GET' || m === 'HEAD') && (p === GIFT_GUIDE_PATH || p === GIFT_GUIDE_PATH + '/')) { if (p !== GIFT_GUIDE_PATH) return moved(GIFT_GUIDE_PATH); SEO.ensureFooter(db); trackVisit(req, 'gear'); return html(200, giftGuidePage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/gear' || p === '/gear/')) { if (p === '/gear') return moved('/gear/'); SEO.ensureFooter(db); trackVisit(req, 'gear'); return html(200, GR.gearPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/link-to-us' || p === '/link-to-us/')) { SEO.ensureFooter(db); trackVisit(req, 'link-to-us'); return html(200, TL.linkToUsPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/sponsor' || p === '/sponsor/' || p === '/advertise/')) return moved('/advertise');
    // The Staking Board was replaced by Tournament Results (Dec 2026).
    if ((m === 'GET' || m === 'HEAD') && (p === '/stakes' || p === '/stakes/')) return moved('/tournament-results');
    if ((m === 'GET' || m === 'HEAD') && (p === SHOT_LINE_PATH || p === SHOT_LINE_PATH + '/')) { if (p !== SHOT_LINE_PATH) return moved(SHOT_LINE_PATH); SEO.ensureFooter(db); trackVisit(req, 'shot-line');
      // Someone opened a link that was shared with the Share button (?ref=share): count it for the admin.
      if (m === 'GET' && url.searchParams.get('ref') === 'share' && !isBot(req.headers['user-agent'])) { try { const day = D.todayIso(); D.recordSponsorClick(db, { day, visitor: visitorId(req, day), sponsor: 'shotline-share-visit', page: '/shot-line' }); } catch {} }
      return html(200, shotLinePage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && p === '/advertise') {
      SEO.ensureFooter(db); trackVisit(req, 'advertise');
      const all = SEO.listedTournaments(db), up = all.filter(t => t.date >= D.todayIso());
      const stats = { listings: all.length, upcoming: up.length, states: new Set(up.map(t => t.venue.state)).size, rooms: SEO.hallCount(db), guides: GU.GUIDES.length };
      return html(200, TL.advertisePage(cfg, stats));
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/directors' || p === '/directors/')) { if (p === '/directors') return moved('/directors/'); SEO.ensureFooter(db); trackVisit(req, 'directors'); return html(200, TL.directorsPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/pool-halls' || p === '/pool-halls/')) { if (p === '/pool-halls') return moved('/pool-halls/'); SEO.ensureFooter(db); trackVisit(req, 'halls'); return html(200, SEO.poolHallsIndexPage(db, cfg), { 'Cache-Control': 'public, max-age=1800' }); }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/pool-halls\/([a-z-]{2,40})(\/)?$/))) {
      if (!x[2]) return moved(`/pool-halls/${x[1]}/`);
      SEO.ensureFooter(db);
      const out = SEO.poolHallsStatePage(db, cfg, x[1]);
      if (!out) return notFoundPage();
      trackVisit(req, 'halls-state');
      return html(200, out, { 'Cache-Control': 'public, max-age=1800' });
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/new' || p === '/new/')) { if (p === '/new') return moved('/new/'); SEO.ensureFooter(db); trackVisit(req, 'new-page'); return html(200, SEO.newTournamentsPage(db, cfg), { 'Cache-Control': 'public, max-age=600' }); }
    if ((m === 'GET' || m === 'HEAD') && p === MOSCONI_PATH + '/calendar.ics') return send(req, res, 200, mosconiIcs(), { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="mosconi-cup-2026.ics"', 'Cache-Control': 'public, max-age=3600', 'X-Robots-Tag': 'noindex' });
    if ((m === 'GET' || m === 'HEAD') && (p === PRO_EVENTS_PATH || p === PRO_EVENTS_PATH + '/')) { if (p !== PRO_EVENTS_PATH) return moved(PRO_EVENTS_PATH); SEO.ensureFooter(db); trackVisit(req, 'pro-events'); return html(200, proEventsPage(cfg), { 'Cache-Control': 'public, max-age=600' }); }
    if ((m === 'GET' || m === 'HEAD') && (p === MOSCONI_PATH || p === MOSCONI_PATH + '/' || p === '/mosconi-cup' || p === '/mosconi-cup/')) { if (p !== MOSCONI_PATH) return moved(MOSCONI_PATH); SEO.ensureFooter(db); trackVisit(req, 'mosconi'); return html(200, mosconiPage(cfg, db)); }
    // Short links for social bios (TikTok bios are plain text, 80 chars). 302 so the targets can change later.
    // Until Dec 1 they land on the Mosconi Cup hub; the landing page counts the visit with its utm tags.
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/(tt|ig|yt|fb)\/?$/))) {
      const [src, campaign] = SHORT_LINKS[x[1]];
      const promo = D.todayIso() < '2026-12-01', pick = picksOpen();
      // While fan picks are open (until 1 PM ET Nov 27), send bio traffic straight to the Pick the winner box.
      res.writeHead(302, { Location: `${promo ? MOSCONI_PATH : '/'}?utm_source=${src}&utm_medium=social&utm_campaign=${pick ? 'mosconi-pick' : promo ? 'mosconi2026' : campaign}${pick ? '#pick-the-winner' : ''}`, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      return res.end();
    }
    // billiardactiontime.com/watch for social posts and Stories: the Mosconi Cup watch-party list (until Dec 1).
    if ((m === 'GET' || m === 'HEAD') && (p === '/watch' || p === '/watch/')) {
      const promo = D.todayIso() < '2026-12-01';
      res.writeHead(302, { Location: `${promo ? MOSCONI_PATH : '/'}?utm_source=social&utm_medium=social&utm_campaign=mosconi-watch${promo ? '#watch-parties' : ''}`, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      return res.end();
    }
    // billiardactiontime.com/efren for Facebook posts and first comments about Efren Reyes.
    if ((m === 'GET' || m === 'HEAD') && (p === '/efren' || p === '/efren/')) {
      res.writeHead(302, { Location: '/blog/efren-reyes-the-magician-pool-legend-beginners-guide?utm_source=facebook&utm_medium=social&utm_campaign=efren', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      return res.end();
    }
    // Sponsor ad clicks: count the click (people per day, the page it came from), then go to the sponsor's store.
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/go\/([a-z0-9-]{2,40})\/?$/)) && SPONSORS[x[1]]) {
      if (m === 'GET' && !isBot(req.headers['user-agent'])) {
        try {
          const day = D.todayIso();
          let page = '(direct or other site)';
          try { const r = new URL(req.headers.referer || ''); if (ownHosts.includes(r.hostname.replace(/^www\./, ''))) page = (r.pathname + (r.hash.startsWith('#/') ? r.hash.split('?')[0] : '')).slice(0, 120) || '/'; } catch {}
          D.recordSponsorClick(db, { day, visitor: visitorId(req, day), sponsor: x[1], page });
        } catch (e) { console.warn('sponsor click not recorded:', e.message); }
      }
      res.writeHead(302, { Location: SPONSORS[x[1]].url, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'origin' });
      return res.end();
    }
    // billiardactiontime.com/jacksonville for Facebook posts about the Pro Billiard Series All Stars (Dec 15-20, 2026).
    if ((m === 'GET' || m === 'HEAD') && (p === '/jacksonville' || p === '/jacksonville/')) {
      res.writeHead(302, { Location: '/blog/pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch?utm_source=facebook&utm_medium=social&utm_campaign=jacksonville#jacksonville-results', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      return res.end();
    }
    // billiardactiontime.com/sevilla for nightly Facebook score posts about the Mezz Sevilla Open (Dec 5-7, 2026).
    if ((m === 'GET' || m === 'HEAD') && (p === '/sevilla' || p === '/sevilla/')) {
      res.writeHead(302, { Location: '/blog/pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch?utm_source=facebook&utm_medium=social&utm_campaign=sevilla#sevilla-results', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      return res.end();
    }
    // Outbound "Subscribe on YouTube" buttons: count the click, then send to the channel's subscribe prompt.
    if ((m === 'GET' || m === 'HEAD') && (p === '/youtube' || p === '/youtube/')) {
      if (m === 'GET') trackVisit(req, 'out-youtube');
      res.writeHead(302, { Location: 'https://www.tiktok.com/@billiardactiontime', // YouTube channel removed Nov 29, 2026
        'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      return res.end();
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/rss.xml' || p === '/rss' || p === '/feed' || p === '/feed/')) return moved('/feed.xml');
    if ((m === 'GET' || m === 'HEAD') && p === '/feed.xml') return send(req, res, 200, SEO.rssFeed(db, cfg), { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=1800' });
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tonight(?:\/([a-z-]{2,40}))?(\/)?$/))) {
      if (!x[2]) return moved(`/tonight/${x[1] ? x[1] + '/' : ''}`);
      SEO.ensureFooter(db);
      const out = SEO.tonightPage(db, cfg, x[1]);
      if (!out) return notFoundPage();
      trackVisit(req, 'tonight-page');
      return html(200, out, { 'Cache-Control': 'public, max-age=600' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/this-weekend(?:\/([a-z-]{2,40}))?(\/)?$/))) {
      if (!x[2]) return moved(`/this-weekend/${x[1] ? x[1] + '/' : ''}`);
      SEO.ensureFooter(db);
      const out = SEO.weekendPage(db, cfg, x[1]);
      if (!out) return notFoundPage();
      trackVisit(req, 'weekend-page');
      return html(200, out, { 'Cache-Control': 'public, max-age=600' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tournament\/([a-z0-9-]{3,220})\/?$/))) {
      SEO.ensureFooter(db);
      const t = SEO.findTournamentBySlug(db, x[1]);
      if (!t) { const to = SEO.fallbackForSlug(db, x[1]); return to ? moved(to) : notFoundPage(); }
      const canon = SEO.tournamentPath(db, t);
      if (canon !== '/tournament/' + x[1]) return moved(canon);
      trackVisit(req, 'tournament-page');
      return html(200, SEO.tournamentPage(db, cfg, t));
    }
    if ((m === 'GET' || m === 'HEAD') && (p === SEO.THANKSGIVING_PATH || p === SEO.THANKSGIVING_PATH + '/')) {
      if (p !== SEO.THANKSGIVING_PATH) return moved(SEO.THANKSGIVING_PATH);
      SEO.ensureFooter(db);
      trackVisit(req, 'thanksgiving-page');
      return html(200, SEO.thanksgivingPage(db, cfg), { 'Cache-Control': 'public, max-age=600' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tournaments(\/.*)?$/))) {
      if (p === '/tournaments') return moved('/tournaments/');
      SEO.ensureFooter(db);
      const parts = (x[1] || '').split('/').filter(Boolean);
      const out = SEO.listingPage(db, cfg, parts);
      if (!out) return notFoundPage();
      trackVisit(req, parts.length ? 'listing-page' : 'states-page');
      return html(200, out);
    }
    // ---- Money Match pages, flyers, calendar files and share graphics ----
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/money-match-flyer\/(\d+)\.img$/))) {
      const mm = String(MM.getFlyer(db, Number(x[1])) || '').match(/^data:(image\/[a-z]+);base64,(.+)$/);
      if (!mm) return send(req, res, 404, 'No flyer', { 'Content-Type': 'text/plain' });
      return send(req, res, 200, Buffer.from(mm[2], 'base64'), { 'Content-Type': mm[1], 'Cache-Control': 'public, max-age=86400' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/money-match\/(\d+)\/card-(og|square|story)\.png$/))) {
      const mm = MM.get(db, Number(x[1]));
      if (!mm || mm.status !== 'published') return send(req, res, 404, cachedCard('site', () => renderSiteShareCard(host)), { 'Content-Type': 'image/png' });
      const format = { og: 'landscape', square: 'square', story: 'story' }[x[2]];
      const png = cachedCard(`mm${mm.id}|${format}|${mm.updatedAt}`, () => renderShareCard(mm, format, host, moneyMatchContent(mm)));
      const dl = url.searchParams.has('download') ? { 'Content-Disposition': `attachment; filename="money-match-${mm.id}-${format}.png"` } : {};
      return send(req, res, 200, png, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600', ...dl });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/money-match\/(\d+)\.ics$/))) {
      const mm = MM.get(db, Number(x[1]));
      if (!mm || mm.status !== 'published') return notFoundPage();
      return send(req, res, 200, MP.ics(cfg, mm), { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="money-match-${mm.id}.ics"` });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/money-match\/([a-z0-9-]{3,200})\/?$/))) {
      SEO.ensureFooter(db);
      const mm = MM.getBySlug(db, x[1]);
      if (!mm || mm.status !== 'published') return notFoundPage();
      trackVisit(req, 'money-page');
      return html(200, MP.matchPage(cfg, mm, { tally: MM.tally(db, mm.id), comments: MM.listComments(db, mm.id), stakes: MM.linkedStakes(db, mm.id) }), { 'Cache-Control': 'no-cache' });
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/money-matches' || p === '/money-matches/')) {
      if (p === '/money-matches') return moved('/money-matches/');
      SEO.ensureFooter(db);
      trackVisit(req, 'money-hub');
      return html(200, MP.hubPage(cfg, MM.listPublic(db)), { 'Cache-Control': 'no-cache' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/money-matches\/player\/([a-z0-9-]{1,120})\/?$/))) {
      SEO.ensureFooter(db);
      const r = MM.playerMatches(db, x[1]);
      if (!r.name) return notFoundPage();
      trackVisit(req, 'money-player');
      return html(200, MP.playerPage(cfg, x[1], r.name, r.matches));
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/match\/(\d+)\/?$/))) {   // shareable Match Finder post
      SEO.ensureFooter(db);
      const post = M.getPost(db, Number(x[1]));
      if (!post || post.status === 'archived') return notFoundPage();
      trackVisit(req, 'match-page');
      return html(200, SEO.matchPage(cfg, post, M.listComments(db, post.id)), { 'Cache-Control': 'public, max-age=60' });
    }
    if (m === 'GET' && (x = p.match(/^\/t\/(\d+)$/))) {           // old tournament links
      const t = D.getTournament(db, Number(x[1]));
      return t && t.status === 'published' ? moved(SEO.tournamentPath(db, t)) : notFoundPage();
    }
    if (m === 'GET' && (x = p.match(/^\/venue\/(\d+)$/))) {
      SEO.ensureFooter(db);
      const out = SEO.venuePage(db, cfg, Number(x[1]));
      if (!out) return notFoundPage();
      if (out.redirect) return moved(out.redirect);
      trackVisit(req, 'venue-page');
      return html(200, out);
    }
    if (m === 'GET' && (x = p.match(/^\/state\/([a-zA-Z]{2})\/?$/))) {   // old state links
      const code = normalizeState(x[1]);
      return code ? moved(SEO.legacyStatePath(code)) : notFoundPage();
    }
    if (m === 'GET' && (p === '/state' || p === '/state/')) return moved('/tournaments/');
    if (m === 'GET' && p === '/sitemap.xml') return send(req, res, 200, SEO.sitemapXml(db, cfg, sitemapExtra()), { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    if (m === 'GET' && p === '/ads.txt' && !fs.existsSync(path.join(PUBLIC_DIR, 'ads.txt'))) {  // public/ads.txt wins when present
      const txt = SEO.adsTxt(cfg);
      return txt ? send(req, res, 200, txt, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }) : json(req, res, 404, { error: 'Not found' });
    }
    if ((m === 'GET' || m === 'HEAD') && (p === SS.GRAPHING_PATH || p === SS.GRAPHING_PATH + '/')) {
      if (p !== SS.GRAPHING_PATH) return moved(SS.GRAPHING_PATH + (url.search || ''));
      flushPageviews(); SEO.ensureFooter(db);
      const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 7;
      return html(200, SS.graphingPage(cfg, D.siteSearchInsights(db, days), days), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
    if (m === 'GET' && p === '/api/search-insights') {
      flushPageviews();
      return json(req, res, 200, D.siteSearchInsights(db, Number(url.searchParams.get('days') || 7)), { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
    if ((m === 'GET' || m === 'HEAD') && (p === SS.PATH || p === SS.PATH + '/')) {
      if (p !== SS.PATH) return moved(SS.PATH + (url.search || ''));
      const q = String(url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      SEO.ensureFooter(db); trackVisit(req, 'site-search');
      const out = SS.searchPage(db, cfg, q);
      if (q && m === 'GET' && !isBot(req.headers['user-agent']) && !tokenOk(req, cfg.adminToken)) {
        try {
          const day = D.todayIso(), key = q.toLowerCase(), k = day + '|' + key, n = SS.search(db, q).total, had = pendingSearches.get(k);
          if (had) { had[2]++; had[3] = n; } else if (pendingSearches.size < 20_000) pendingSearches.set(k, [day, key, 1, n]);
        } catch {}
      }
      return html(200, out, { 'Cache-Control': 'no-store' });
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/learn-pool' || p === BL.LEARN_PATH)) { if (p === '/learn-pool') return moved(BL.LEARN_PATH); SEO.ensureFooter(db); trackVisit(req, 'guides'); return html(200, BL.learnPoolPage(cfg)); }
    // Home page fan vote (src/polls.js): one vote per person, results after voting.
    if ((m === 'GET' || m === 'POST') && (x = p.match(/^\/api\/poll\/([a-z0-9-]{2,40})$/)) && POLL.POLLS[x[1]]) {
      const ck = (String(req.headers.cookie || '').match(/(?:^|;\s*)bat_v=([A-Za-z0-9_-]{16,64})/) || [])[1];
      const cookie = ck || POLL.newId();
      const setCk = ck ? {} : { 'Set-Cookie': `bat_v=${cookie}; Path=/; Max-Age=63072000; HttpOnly; Secure; SameSite=Lax` };
      const b = m === 'POST' ? ((await readJson(req, 500)) || {}) : {};
      const who = { cookie, token: b.token || url.searchParams.get('t') || '', ip: clientIp(req), ua: req.headers['user-agent'] };
      if (m === 'GET') return json(req, res, 200, POLL.pollState(db, x[1], who), { 'Cache-Control': 'no-store', ...setCk });
      if (isBot(req.headers['user-agent'])) return json(req, res, 403, { error: 'Votes are for people.' });
      if (limitedBy(joinHits, clientIp(req) + ':poll', 30, 3_600_000)) return json(req, res, 429, { error: 'Too many tries. Try again later.' });
      const st = POLL.vote(db, x[1], who, String(b.choice || ''));
      return st ? json(req, res, 200, st, { 'Cache-Control': 'no-store', ...setCk }) : json(req, res, 400, { error: 'Pick one of the two.' });
    }
    // Pool quizzes (src/quizzes.js)
    if ((m === 'GET' || m === 'HEAD') && (p === '/quizzes' || p === '/quizzes/')) { if (p === '/quizzes') return moved('/quizzes/'); SEO.ensureFooter(db); trackVisit(req, 'guides'); return html(200, QZ.quizIndexPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/quizzes\/([a-z0-9-]+)\/?$/))) {
      const out = QZ.quizPage(cfg, x[1]);
      if (out) { SEO.ensureFooter(db); trackVisit(req, 'guides'); return html(200, out); }
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/blog' || p === '/blog/')) { if (p === '/blog') return moved('/blog/'); SEO.ensureFooter(db); trackVisit(req, 'guides'); return html(200, BL.blogIndexPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/blog\/([a-z0-9-]{2,80})\/?$/))) {
      SEO.ensureFooter(db);
      const out = BL.blogPostPage(cfg, x[1]);
      if (!out) return notFoundPage();
      trackVisit(req, 'guides');
      return html(200, out);
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/guides' || p === '/guides/')) { if (p === '/guides') return moved('/guides/'); SEO.ensureFooter(db); trackVisit(req, 'guides'); return html(200, GU.guidesIndexPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/guides\/([a-z0-9-]{2,80})\/?$/))) {
      SEO.ensureFooter(db);
      const GAME_OF = { '8-ball-rules': '8-Ball', '9-ball-rules': '9-Ball', '10-ball-rules': '10-Ball', 'one-pocket': 'One Pocket', 'scotch-doubles': 'Scotch Doubles', 'bank-pool-rules': 'Banks', 'straight-pool-rules': 'Straight Pool', '8-ball-patterns': '8-Ball', '9-ball-strategy': '9-Ball', 'bar-rules-vs-tournament-rules': '8-Ball' };
      const out = GR.tagAmazon(cfg, GU.guidePage(cfg, x[1], GR.gearBox(cfg, x[1]) + (GAME_OF[x[1]] ? SEO.upcomingGameHtml(db, GAME_OF[x[1]]) : SEO.tonightCta(db))));
      if (!out) return notFoundPage();
      if (m === 'GET') trackVisit(req, 'guide', { article: x[1] }); else trackVisit(req, 'guide');
      return html(200, out);
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/big-tournaments' || p === '/big-tournaments/')) { if (p === '/big-tournaments') return moved('/big-tournaments/'); SEO.ensureFooter(db); trackVisit(req, 'big-page'); return html(200, SEO.bigTournamentsPage(db, cfg), { 'Cache-Control': 'public, max-age=600' }); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/tools' || p === '/tools/')) { if (p === '/tools') return moved('/tools/'); SEO.ensureFooter(db); trackVisit(req, 'tools'); return html(200, TL.toolsIndexPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/trick-shots' || p === '/trick-shots/')) { if (p === '/trick-shots') return moved('/trick-shots/'); SEO.ensureFooter(db); trackVisit(req, 'trick-shots'); return html(200, TS.trickShotsIndexPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/trick-shots\/([a-z0-9-]{2,80})\/?$/))) {
      SEO.ensureFooter(db);
      const out = TS.trickShotPage(cfg, x[1])?.replace('</article>\n  <section class="sec seo-sec"><h2>Next shot</h2>', '</article>' + GR.gearBox(cfg, x[1]) + SEO.tonightCta(db) + '\n  <section class="sec seo-sec"><h2>Next shot</h2>');
      if (!out) return notFoundPage();
      trackVisit(req, 'trick-shot');
      return html(200, out);
    }
    // The browser games (/play/... and Shot Lab) were taken down; old links and search results go to the closest guide.
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/(?:play(?:\/([a-z-]*))?\/?|shot-lab\/?)$/))) {
      const GONE = { 'aim-trainer': '/guides/how-to-aim-in-pool', 'bank-trainer': '/guides/how-to-bank-in-pool', 'kick-trainer': '/guides/how-to-kick-in-pool',
        'lag-challenge': '/blog/how-the-lag-works-in-pool-who-breaks-first-rules-tips-beginners', 'which-game': '/guides/pool-games-to-play', 'practice-log': '/guides/pool-practice-drills' };
      return moved(p.startsWith('/shot-lab') ? '/guides/how-to-aim-in-pool' : (GONE[x[1]] || '/trick-shots/'));
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/tools/brackets' || p === '/tools/brackets/')) { if (p === '/tools/brackets') return moved('/tools/brackets/'); SEO.ensureFooter(db); trackVisit(req, 'brackets'); return html(200, BR.bracketsIndexPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tools\/brackets\/(\d{1,3})\/?$/))) {
      SEO.ensureFooter(db);
      const out = BR.bracketPage(cfg, x[1]);
      if (!out) return notFoundPage();
      trackVisit(req, 'bracket');
      return html(200, out, { 'Cache-Control': 'public, max-age=3600' });
    }
    if ((m === 'GET' || m === 'HEAD') && (x = p.match(/^\/tools\/([a-z0-9-]{2,80})\/?$/))) {
      SEO.ensureFooter(db);
      const out = TL.toolPage(cfg, x[1]);
      if (!out) return notFoundPage();
      trackVisit(req, 'tool');
      return html(200, out);
    }
    if ((m === 'GET' || m === 'HEAD') && (p === '/about' || p === '/about/')) { SEO.ensureFooter(db); trackVisit(req, 'about'); return html(200, GU.aboutPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === SIGNUP_QR_PATH || p === SIGNUP_QR_PATH + '/')) return send(req, res, 200, signupQrPage(), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' });
    if ((m === 'GET' || m === 'HEAD') && (p === SIGNUP_PATH || p === SIGNUP_PATH + '/')) return send(req, res, 200, signupPage(), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    if ((m === 'GET' || m === 'HEAD') && (p === MAIL_CLUB_PATH || p === MAIL_CLUB_PATH + '/')) { SEO.ensureFooter(db); trackVisit(req, 'mail-club'); return html(200, mailClubPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/contact' || p === '/contact/')) { SEO.ensureFooter(db); trackVisit(req, 'contact'); return html(200, GU.contactPage(cfg)); }
    if ((m === 'GET' || m === 'HEAD') && (p === '/terms' || p === '/terms/')) { SEO.ensureFooter(db); trackVisit(req, 'terms'); return html(200, SEO.termsPage(cfg)); }
    if (m === 'GET' && (p === '/privacy' || p === '/privacy/')) { SEO.ensureFooter(db); return send(req, res, 200, SEO.privacyPage(cfg), { 'Content-Type': 'text/html; charset=utf-8' }); }
    // Lets Chrome prefetch our pages from Google results through its privacy proxy, so clicks open faster.
    if (m === 'GET' && p === '/.well-known/traffic-advice') return send(req, res, 200, JSON.stringify([{ user_agent: 'prefetch-proxy', google_prefetch_proxy_eap: { fraction: 1.0 } }]), { 'Content-Type': 'application/trafficadvice+json', 'Cache-Control': 'public, max-age=86400' });
    // Phones and browsers ask for these at the site root regardless of the page's link tags.
    if ((m === 'GET' || m === 'HEAD') && (p === '/apple-touch-icon.png' || p === '/apple-touch-icon-precomposed.png')) return moved('/icons/apple-touch-icon.png');
    if (m === 'GET' && p === `/${INDEXNOW_KEY}.txt`) return send(req, res, 200, INDEXNOW_KEY, { 'Content-Type': 'text/plain; charset=utf-8' });
    // /go/ links (sponsor and banner click counters) are NOT blocked here: Google has to open them to see their
    // "noindex" header, or it lists them as "Indexed, though blocked by robots.txt". Bots aren't counted as clicks.
    // Tournament flyer images are allowed so they can show up in Google Images.
    if (m === 'GET' && p === '/robots.txt') return send(req, res, 200, `User-agent: *\nAllow: /\nAllow: /api/tournaments/*/flyer\nDisallow: /api/\nDisallow: /download/\nSitemap: ${cfg.publicUrl}/sitemap.xml\n`, { 'Content-Type': 'text/plain; charset=utf-8' });

    const appPage = (m === 'GET' || m === 'HEAD') ? appPageFor(p) : null;
    if (appPage) {
      if (m === 'GET') trackVisit(req);
      return send(req, res, 200, shellHtml(appPage), { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' });
    }
    if (m === 'GET' || m === 'HEAD') {
      const rel = p === '/' ? 'index.html' : decodeURIComponent(p).replace(/^\/+/, '');
      const file = path.resolve(PUBLIC_DIR, rel);
      if (file.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const ext = path.extname(file);
        if (rel === 'index.html' && m === 'GET') trackVisit(req);
        let body = fs.readFileSync(file);
        // Crawlable links to the state/city/game pages, so search engines can find them from the home page.
        if (rel === 'index.html') body = Buffer.from(shellHtml(null));
        const versioned = ASSET_V.has(rel) && new URL(req.url, 'http://x').searchParams.get('v') === ASSET_V.get(rel);
        return send(req, res, 200, body, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
      }
    }
    // Pages get the branded "Page not found" page; API calls and files keep a plain answer.
    if ((m === 'GET' || m === 'HEAD') && !p.startsWith('/api/') && !/\.[a-z0-9]{2,5}$/i.test(p)) return notFoundPage();
    return json(req, res, 404, { error: 'Not found' });
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch(e => {
      if (e instanceof HttpError) return json(req, res, e.status, { error: e.message });
      log('request error: ' + (e.stack || e));
      json(req, res, 500, { error: 'Something went wrong' });
    });
  });
  server.syncNow = syncNow;
  server.flushPageviews = flushPageviews;
  // Site search: read our own pages (guides, blog, tools...) so they can be searched. Started by server.js.
  server.buildSearchIndex = () => SS.buildPages(fetchFn, `http://127.0.0.1:${cfg.port}`,
    ['/tournaments/', '/this-weekend/', '/tonight/', '/new/', '/pool-halls/', '/big-tournaments/', '/privacy', ...sitemapExtra().map(e => e.path)], { log });
  // IndexNow: tell Bing (and the engines that share its index: DuckDuckGo, Yahoo, ChatGPT search) about pages we
  // have not announced yet. First run sends the whole sitemap once; after that only new pages. Off for local runs.
  server.indexNow = async () => {
    if (!/^https:\/\/(?!localhost)/.test(cfg.publicUrl) || process.env.INDEXNOW === 'off') return;
    const r = await fetchFn(`http://127.0.0.1:${cfg.port}/sitemap.xml`); if (!r.ok) return;
    const all = [...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'));
    const sent = new Set(db.prepare('SELECT url FROM indexnow_sent').all().map(x => x.url));
    const fresh = all.filter(u => !sent.has(u)).slice(0, 10000);
    if (!fresh.length) return;
    const host = new URL(cfg.publicUrl).host;
    const res2 = await fetchFn('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${cfg.publicUrl}/${INDEXNOW_KEY}.txt`, urlList: fresh }) });
    if (res2.status === 200 || res2.status === 202) {
      const ins = db.prepare('INSERT OR IGNORE INTO indexnow_sent (url) VALUES (?)');
      db.exec('BEGIN'); for (const u of fresh) ins.run(u); db.exec('COMMIT');
    }
    log(`IndexNow: sent ${fresh.length} pages, status ${res2.status}`);
  };
  return server;
}
