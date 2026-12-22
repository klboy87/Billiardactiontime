// Builds the daily subscriber email: two picks (new articles first, then a rotating mix of
// practice drills and guides), today's pro streams, this week's tournament results, plus a link to tonight's tournaments. Run by the nightly update:
//   node scripts/daily-email.mjs            -> prints {subject, html, text, picks} as JSON
//   node scripts/daily-email.mjs --commit   -> same, and records the picks in data/daily-email-state.json
//   --picks a,b,c   send these slugs instead of the rotation     --intro   add the welcome note
//   --results-only  just the results email (no picks, nothing recorded)   --from/--to YYYY-MM-DD   results dates (default yesterday)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { GUIDES } from '../src/guides.js';
import { SHOTS } from '../src/trickshots.js';
import { emailPromoHtml, emailPromoText, openPixel } from '../src/yirpromo.js';

const SITE = 'https://billiardactiontime.com';
const STATE = new URL('../data/daily-email-state.json', import.meta.url);
const args = process.argv.slice(2);
const flag = f => args.includes(f);
const opt = f => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };

const items = [
  ...GUIDES.map(g => ({ slug: g.slug, path: `/guides/${g.slug}`, title: g.title, desc: g.desc, kind: 'guide' })),
  ...SHOTS.map(s => ({ slug: s.slug, path: `/trick-shots/${s.slug}`, title: s.title, desc: s.desc, kind: 'drill' }))
];
const bySlug = new Map(items.map(i => [i.slug, i]));
// Skill-building guides count as drills, so each email can pair something to practice with something to read.
const DRILLY = /drill|practice|training|stroke|position|aim|bank|kick|break|draw|routine|stance|stop-shot|scratch|combination|cut-shot|bridge|chalk|safety|patterns|english|jump|masse|film|dominant-eye|mistakes/;
const isDrill = i => i.kind === 'drill' || DRILLY.test(i.slug);

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { known: items.map(i => i.slug), queue: [], sent: [], log: [] };
// Anything published since the last run jumps the line, newest last-added first in the order it appears.
for (const i of items) if (!state.known.includes(i.slug)) { state.known.push(i.slug); if (!state.queue.includes(i.slug)) state.queue.push(i.slug); }

function choose() {
  if (opt('--picks')) return opt('--picks').split(',').map(s => s.trim()).filter(s => bySlug.has(s));
  const picks = state.queue.filter(s => bySlug.has(s)).slice(0, 2);
  const fresh = want => items.find(i => !state.sent.includes(i.slug) && !picks.includes(i.slug) && isDrill(i) === want);
  for (const want of [true, false]) {
    if (picks.length >= 2) break;
    let next = fresh(want) || fresh(!want);
    if (!next) { state.sent = []; next = fresh(want) || fresh(!want); }
    if (next) picks.push(next.slug);
  }
  return picks;
}

const picks = choose();
const chosen = picks.map(s => bySlug.get(s));
const date = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Detroit' });
const link = (path, tag) => `${SITE}${path}?utm_source=newsletter&utm_medium=email&utm_content=${tag}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const intro = flag('--intro') || !state.log.length; // the very first daily email explains what subscribers will get
const introText = 'Welcome to the new Billiard Action Time daily email. Every day we send two things worth your time: a new article or a practice drill, plus a quick way to find a tournament near you. Here are the picks for today.';

// Every email points people to the Results tab: this week's count and the biggest results, from the live site.
// The email task can't always reach the live site from its cloud network, so the nightly update also saves the
// results into data/email-results.json (see scripts/save-email-results.mjs); that copy is used when the site can't be reached.
const SAVED = new URL('../data/email-results.json', import.meta.url);
const saved = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : null;
let week = null;
try { const r = await fetch(`${SITE}/api/results-week`, { signal: AbortSignal.timeout(20000) }); if (r.ok) week = await r.json(); } catch {}
if (!week && saved?.week) week = saved.week;
const resultsLink = `${SITE}/r/all`;   // counted as an email results click, then opens the Results page
const fmtN = n => Number(n || 0).toLocaleString('en-US');
const shortDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekLine = week && week.count ? `${fmtN(week.count)} tournament results from ${fmtN(week.states)} states came in this week.` : 'New tournament results come in every day.';
const resultsHtml = `<div style="margin:18px 0;padding:14px 16px;background-color:#0f1b2d;border-radius:10px;color:#ffffff;line-height:1.5">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:#f3c34a;font-weight:700">🏆 Tournament results</p>
<p style="margin:0 0 6px;font-size:18px;font-weight:700;color:#ffffff">Check out the results from tournaments in your state</p>
<p style="margin:0 0 8px;color:#c9d8ec">${esc(weekLine)} See who won, the payouts and the full brackets, by state and by month.</p>
${week && week.top && week.top.length ? `<ul style="margin:0 0 10px;padding-left:18px;color:#ffffff">${week.top.map(r => `<li style="margin:0 0 4px"><b>${esc(r.winner)}</b> won ${esc(r.name)} <span style="color:#c9d8ec">(${esc(r.city)}, ${esc(r.state)} · ${esc(shortDay(r.date))}${r.players ? ` · ${r.players} ${/&| and |\//.test(r.winner || '') ? 'teams' : 'players'}` : ''})</span></li>`).join('')}</ul>` : ''}
<a href="${resultsLink}" style="display:inline-block;background-color:#f3c34a;color:#0f1b2d;font-weight:700;text-decoration:none;padding:9px 14px;border-radius:8px">See this week's results &rarr;</a></div>`;
const resultsText = ['CHECK OUT THE RESULTS FROM TOURNAMENTS IN YOUR STATE', weekLine,
  ...(week && week.top ? week.top.map(r => `- ${r.winner} won ${r.name} (${r.city}, ${r.state}, ${shortDay(r.date)})`) : []), resultsLink, ''];

// Every tournament with 20 or more players and its top finishers (with payouts when the room entered them),
// the same results as the website's Results tab. Default: yesterday's results (Detroit date).
const detroitDay = (offset = 0) => { const d = new Date(Date.now() + offset * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Detroit' }).format(d); };
const rFrom = opt('--from') || detroitDay(-1), rTo = opt('--to') || rFrom;
let ranked = [];
try { const r = await fetch(`${SITE}/api/results-list?from=${rFrom}&to=${rTo}&min=20&fill=1`, { signal: AbortSignal.timeout(30000) }); if (r.ok) ranked = (await r.json()).results || []; } catch {}
if (!ranked.length && saved?.lists?.[`${rFrom}_${rTo}`]) ranked = saved.lists[`${rFrom}_${rTo}`];
const placeName = n => ['', '1st', '2nd', '3rd'][n] || n + 'th';
const teamWord = r => /&| and |\//.test((r.places[0] || {}).name || '') ? 'teams' : 'players';
const finishers = r => [1, 2, 3].map(n => { const ps = r.places.filter(p => p.place === n); if (!ps.length) return null;
  const pay = ps.find(p => p.payout)?.payout; return { n, names: ps.map(p => p.name).join(' & '), pay }; }).filter(Boolean);
const rangeLabel = rFrom === rTo ? new Date(rFrom + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
  : `${new Date(rFrom + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}–${new Date(rTo + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
const STATES = {AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'Washington DC',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
const stName = c => (STATES[c] || c).toUpperCase();
// Compact block list, grouped by state (A-Z), biggest fields first in each state: two short lines per tournament.
const byState = ranked.slice().sort((a, b) => a.state.localeCompare(b.state) || (b.players || 0) - (a.players || 0));
const medalLine = r => finishers(r).map(f => `${['', '🥇', '🥈', '🥉'][f.n]} ${esc(f.names)}${f.pay ? ` <b style="color:#15803d">${esc(f.pay)}</b>` : ''}`).join(' &nbsp;·&nbsp; ');
const rankedHtml = ranked.length ? `<p style="margin:22px 0 4px;font-size:18px;font-weight:800">🏆 Tournament results: ${esc(rangeLabel)}</p>
<p style="margin:0 0 8px;color:#4b5563;font-size:13px;line-height:1.4">${ranked.length} tournament${ranked.length === 1 ? '' : 's'}, by state. Tap a tournament to see the full result.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;line-height:1.35">${byState.map((r, k) => `${k === 0 || byState[k - 1].state !== r.state ? `<tr><td colspan="2" style="background-color:#0f1b2d;color:#f3c34a;font-weight:800;padding:4px 8px;font-size:12px;letter-spacing:.06em">${esc(stName(r.state))}</td></tr>` : ''}<tr style="background-color:${k % 2 ? '#f8fafc' : '#ffffff'}"><td style="padding:5px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top">
<a href="${SITE}/r/${esc(r.id)}" style="color:#1d4ed8;font-weight:700;text-decoration:none">${esc(r.name)}</a> <span style="color:#6b7280">· ${esc(r.venue)}, ${esc(r.city)} · ${r.game ? esc(r.game) + ' · ' : ''}${r.players} ${teamWord(r)}${r.entry ? ` · ${esc(r.entry)}` : ''}</span><br>${medalLine(r)}</td></tr>`).join('')}</table>
<p style="margin:10px 0 0"><a href="${resultsLink}" style="color:#1d4ed8;font-weight:700">See every result, by state and month &rarr;</a></p>` : '';
const rankedText = ranked.length ? [`TOURNAMENT RESULTS: ${rangeLabel.toUpperCase()} (${ranked.length} tournaments, by state)`, '',
  ...byState.flatMap((r, k) => [...(k === 0 || byState[k - 1].state !== r.state ? [`== ${stName(r.state)} ==`] : []),
    `${r.name} · ${r.venue}, ${r.city} · ${r.game ? r.game + ' · ' : ''}${r.players} ${teamWord(r)}`,
    '  ' + finishers(r).map(f => `${placeName(f.n)} ${f.names}${f.pay ? ' ' + f.pay : ''}`).join(' · '), `  ${SITE}/r/${r.id}`]), '', `All results: ${resultsLink}`, ''] : [];
const resultsOnly = flag('--results-only');
// Every email carries the 2026 Year in Review box (clicks counted through /go/yir) and an open-counting pixel.
const sentDay = detroitDay(0);
const yirHtml = emailPromoHtml(SITE, resultsOnly ? 'email-results' : 'email-daily');
const yirText = [emailPromoText(SITE, resultsOnly ? 'email-results' : 'email-daily'), ''];
const pixel = openPixel(SITE, resultsOnly ? 'results' : 'daily', sentDay);

// "Watch live today": pro events being played today (from content/pro-events.json, which is in the repo, so this
// works even when the email task can't reach the site). Nothing live today: the next event starting within 14 days.
const PRO = new URL('../content/pro-events.json', import.meta.url);
const proEvents = existsSync(PRO) ? (JSON.parse(readFileSync(PRO, 'utf8')).events || []) : [];
const todayD = detroitDay(0);
const dayNo = e => Math.round((Date.parse(todayD) - Date.parse(e.start)) / 864e5) + 1;
const daysOf = e => Math.round((Date.parse(e.end) - Date.parse(e.start)) / 864e5) + 1;
const shortD = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const liveNow = proEvents.filter(e => e.start <= todayD && e.end >= todayD);
const soon = liveNow.length ? [] : proEvents.filter(e => e.start > todayD && e.start <= detroitDay(14)).slice(0, 1);
const proLink = link('/pro-events', 'watchlive');
const liveHtml = liveNow.length || soon.length ? `<div style="margin:18px 0;padding:14px 16px;background-color:#fff7ed;border:1px solid #fed7aa;border-radius:10px;line-height:1.5">
<p style="margin:0 0 6px;font-size:18px;font-weight:800">📺 ${liveNow.length ? 'Watch live today' : 'Next big stream'}</p>
${(liveNow.length ? liveNow : soon).map(e => `<p style="margin:0 0 8px"><b>${esc(e.name)}</b> <span style="color:#6b7280">· ${esc(e.city)} · ${liveNow.length ? (daysOf(e) > 1 ? `day ${dayNo(e)} of ${daysOf(e)}` : 'today') : `${esc(shortD(e.start))}–${esc(shortD(e.end))}`}</span><br>Watch: ${e.watchUrl ? `<a href="${esc(e.watchUrl)}" style="color:#c2410c;font-weight:700">${esc(e.watch)}</a>` : esc(e.watch || 'stream to be announced')}</p>`).join('')}
<a href="${proLink}" style="color:#1d4ed8;font-weight:700">Schedules, players and how to watch &rarr;</a></div>` : '';
const liveText = liveNow.length || soon.length ? [liveNow.length ? 'WATCH LIVE TODAY' : 'NEXT BIG STREAM',
  ...(liveNow.length ? liveNow : soon).map(e => `${e.name} (${e.city}, ${liveNow.length ? (daysOf(e) > 1 ? `day ${dayNo(e)} of ${daysOf(e)}` : 'today') : `${shortD(e.start)}-${shortD(e.end)}`}). Watch: ${e.watch || 'to be announced'}${e.watchUrl ? ' ' + e.watchUrl : ''}`),
  `How to watch: ${proLink}`, ''] : [];

// "The Weekly Rack by mail" card: asks readers for their mailing address so we can mail them the printed
// weekly newsletter. Email can't hold a form that works everywhere, so the button opens the address page.
const mailLink = link('/mail-club', 'mailclub');
const mailHtml = `<div style="margin:18px 0;padding:18px 16px;background-color:#0b3d2e;border-radius:12px;color:#ffffff;text-align:center;line-height:1.5">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#f2c94c;font-weight:700">📬 Free pool newsletter by mail</p>
<p style="margin:0 0 6px;font-size:20px;font-weight:800;color:#ffffff">Get The Weekly Rack in your mailbox</p>
<p style="margin:0 0 12px;color:#d6e9df">Our printed newsletter, mailed to you every week: the big tournament results, who won what, and the events coming up. Free. Just add your mailing address.</p>
<a href="${mailLink}" style="display:inline-block;background-color:#f2c94c;color:#111111;font-weight:800;font-size:17px;text-decoration:none;padding:12px 20px;border-radius:10px">Add my mailing address &rarr;</a>
<p style="margin:10px 0 0;font-size:12px;color:#b9d3c6">US addresses only. We never sell or share it.</p></div>`;
const mailText = ['GET THE WEEKLY RACK IN YOUR MAILBOX (FREE)', 'Our printed newsletter, mailed to you every week: the big tournament results, who won what, and the events coming up. Just add your mailing address:', mailLink, ''];

const subject = resultsOnly ? `Tournament results: ${ranked.length} tournaments (${rangeLabel})`
  : chosen.length === 1 ? chosen[0].title
  : intro ? `New on Billiard Action Time: ${chosen[0].title.split(':')[0]} and more`
  : `${chosen[0].title.split(':')[0]} + ${chosen[1].title.split(':')[0]}`;

const card = (i, n) => `<tr><td style="padding:14px 0;border-top:1px solid #e5e7eb">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:#15803d;font-weight:700">${isDrill(i) ? 'Practice drill' : 'Read'}</p>
<p style="margin:0 0 6px;font-size:18px;font-weight:700"><a href="${link(i.path, 'pick' + (n + 1))}" style="color:#111827;text-decoration:none">${esc(i.title)}</a></p>
<p style="margin:0 0 8px;color:#4b5563;line-height:1.5">${esc(i.desc)}</p>
<a href="${link(i.path, 'pick' + (n + 1))}" style="color:#1d4ed8;font-weight:700">Read it &rarr;</a></td></tr>`;

const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111827">
<p style="margin:0 0 4px;font-size:20px;font-weight:800;color:#1d4ed8">🎱 Billiard Action Time</p>
<p style="margin:0 0 14px;color:#6b7280;font-size:13px">${esc(date)}</p>
${yirHtml}
${resultsOnly ? `<p style="line-height:1.5">Here are today's tournament results: who finished on top and what they won.</p>${rankedHtml}${mailHtml}${resultsHtml}` : `${intro ? `<p style="line-height:1.5">${esc(introText)}</p>` : '<p style="line-height:1.5">Your two picks for today:</p>'}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${chosen.map(card).join('')}</table>
${mailHtml}${liveHtml}${resultsHtml}${rankedHtml}`}
<p style="margin:18px 0;padding:12px 14px;background-color:#f0fdf4;border-radius:8px;line-height:1.5">🏆 <b>Want to play tonight?</b> <a href="${link('/tonight/', 'tonight')}" style="color:#15803d;font-weight:700">See every tournament near you tonight</a> or <a href="${link('/this-weekend/', 'weekend')}" style="color:#15803d;font-weight:700">this weekend</a>.</p>
<p style="line-height:1.5">See you at the table,<br>The Billiard Action Time team</p>
<p style="font-size:12px;color:#6b7280;line-height:1.5">You're getting this because you signed up at billiardactiontime.com. Don't want these emails? Just reply "unsubscribe" and we'll take you off the list.</p>${pixel}</div>`;

const text = [
  'Billiard Action Time', date, '',
  ...yirText,
  ...(resultsOnly ? ["Here are today's tournament results: who finished on top and what they won.", '', ...rankedText, ...mailText, ...resultsText]
    : [intro ? introText : 'Your two picks for today:', '', ...chosen.flatMap((i, n) => [`${isDrill(i) ? 'PRACTICE DRILL' : 'READ'}: ${i.title}`, i.desc, link(i.path, 'pick' + (n + 1)), '']), ...mailText, ...liveText, ...resultsText, ...rankedText]),
  `Want to play tonight? ${link('/tonight/', 'tonight')}`, '',
  'See you at the table,', 'The Billiard Action Time team', '',
  'Don\'t want these emails? Just reply "unsubscribe" and we\'ll take you off the list.'
].join('\n');

if (flag('--commit') && !resultsOnly) {
  state.queue = state.queue.filter(s => !picks.includes(s));
  state.sent = [...new Set([...state.sent, ...picks])];
  state.log = [...state.log, { date: new Date().toISOString().slice(0, 10), picks }].slice(-60);
  writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
}
process.stdout.write(JSON.stringify({ subject, picks, html, text }, null, 2) + '\n');
