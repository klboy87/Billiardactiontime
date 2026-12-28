import { withAds } from './ads.js';
// Blog / news section (/blog/). One JSON file per post in content/blog/ -- see AUTOMATION.md.
import { linkAmazonWords, DISCLOSURE } from './amazonlinks.js';
// Shape: { "slug", "title", "date": "YYYY-MM-DD", "description", "body": "<p>html</p>",
//          "sources": [{"title","url"}] or ["https://..."], "image": "https://..." (optional),
//          "youtubeId": "11-char ID from OUR channel only" (optional), "youtubeTitle", "youtubeCredit" (optional) }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layout, shareStrip } from './seo.js';
import { YOUTUBE_OUT, youtubeCtaHtml, youtubeEmbedHtml, youtubeShortsHtml, validYoutubeId, featuredVideoHtml, mosconiPickCardHtml, inlineVideosHtml } from './social.js';

const VIDEO_MARK = '<!--youtube-->';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'blog');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const niceDate = d => { const [y, m, day] = d.split('-').map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };
const httpUrl = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };

// Funnel box shown at the end of every post: weekly tournaments near you + the daily email.
const FUNNEL = `<section class="card seo-cta" style="margin:18px 0;padding:18px 20px;border:2px solid #c9a227">
  <h2 class="seo-h2" style="margin-top:0">🎱 Find a weekly tournament near you →</h2>
  <p style="margin:6px 0 10px"><a href="/tonight/"><b>Tournaments tonight</b></a> · <a href="/this-weekend/"><b>This weekend</b></a> · <a href="/tournaments/"><b>Browse by state</b></a></p>
  <p class="muted" style="margin:0 0 10px">Or get a daily pool tip and the best tournaments near you by email. Free, unsubscribe any time.</p>
  <form class="sub-form" data-sub data-source="blog" action="/alerts" method="get"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-green" type="submit">Sign Me Up</button></form><p class="sub-msg" aria-live="polite"></p></section>`;
// Hand-picked cross-links (Grok list items 5, 12, 18, 20, 24, 27, 28, 30). [href, label]
const B = s => '/blog/' + s;
const RULES8 = [B('8-ball-rules-explained-beginners-guide-open-table-called-pockets'), '8-ball rules explained: open table and called pockets →'];
const STRAT8 = [B('8-ball-strategy-pattern-play-run-out-beginners-guide'), '8-ball strategy: pattern play and running out →'];
const SPEED = [B('pool-speed-control-how-hard-to-hit-cue-ball-beginners'), 'Speed control: how hard to hit the cue ball →'];
const BRIDGE = [B('how-to-build-a-solid-pool-bridge-and-stance'), 'How to build a solid bridge and stance →'];
const GRIP = [B('how-to-hold-a-pool-cue-grip-hand-beginners-guide'), 'How to hold a pool cue →'];
const FARGO = [B('fargo-rating-explained-pool-skill-levels-for-beginners'), 'Not sure your skill level? Fargo explained →'];
const DEC = [B('pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch'), "What's next in December: Sevilla, Hanoi, Jacksonville →"];
const CAL27 = [B('pool-calendar-early-2027-taipei-world-grand-prix-barcelona-premier-league'), 'Early 2027 pro pool calendar →'];
const RELATED = {
  'how-to-join-a-pool-league-apa-bca-vnea-beginners-guide': [FARGO, [B('how-to-read-a-pool-tournament-bracket-beginners-guide'), 'How to read a tournament bracket →']],
  'how-to-read-a-pool-tournament-bracket-beginners-guide': [[B('how-to-join-a-pool-league-apa-bca-vnea-beginners-guide'), 'How to join a pool league →'], FARGO],
  'fargo-rating-explained-pool-skill-levels-for-beginners': [[B('how-to-join-a-pool-league-apa-bca-vnea-beginners-guide'), 'How to join a pool league →']],
  '8-ball-rules-explained-beginners-guide-open-table-called-pockets': [STRAT8, [B('pool-ball-numbers-and-colors-explained-solids-stripes-guide'), 'Pool ball numbers and colors explained →']],
  'pool-ball-numbers-and-colors-explained-solids-stripes-guide': [RULES8],
  '8-ball-strategy-pattern-play-run-out-beginners-guide': [RULES8, SPEED],
  'how-to-use-a-mechanical-bridge-pool-rake-beginners-guide': [BRIDGE, ['/guides/pool-bridge-types', 'Pool bridges: open, closed, rail and mechanical →']],
  'how-to-build-a-solid-pool-bridge-and-stance': [[B('how-to-use-a-mechanical-bridge-pool-rake-beginners-guide'), 'How to use a mechanical bridge →']],
  'pool-speed-control-how-hard-to-hit-cue-ball-beginners': [STRAT8, [B('pool-under-pressure-5-tricks-to-stay-calm-and-play-better'), 'Play pool under pressure: 5 tricks →']],
  'pool-warm-up-routine-10-minutes-before-you-play': [GRIP, BRIDGE, ['/tonight/', "Warming up for league night? Find tonight's tournaments →"]],
  'pool-under-pressure-5-tricks-to-stay-calm-and-play-better': [SPEED, STRAT8],
  'mosconi-cup-history-winners-records-streaks-usa-vs-europe': [[B('mosconi-cup-2026-final-results-europe-win-11-8'), 'Mosconi Cup 2026 final: Europe win 11-8 →'], DEC],
  'push-out-rule-9-ball-explained-beginners-guide': [[B('nine-ball-rules-explained-before-mosconi-cup'), '9-ball rules explained →'], DEC],
  'mosconi-cup-2026-final-results-europe-win-11-8': [DEC, [B('mosconi-cup-history-winners-records-streaks-usa-vs-europe'), 'Mosconi Cup history: streaks and records →']],
  'pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch': [CAL27, ['/pro-events', 'Full pro pool calendar and where to watch →']],
  'pool-calendar-early-2027-taipei-world-grand-prix-barcelona-premier-league': [DEC, ['/pro-events', 'Full pro pool calendar and where to watch →']],
  '3-fun-pool-games-to-play-with-friends-cutthroat-rotation-bank-pool': [RULES8, [B('one-pocket-pool-rules-explained-beginners-guide'), 'One-pocket rules explained →'], [B('straight-pool-14-1-rules-explained-for-beginners'), 'Straight pool (14.1) rules →']],
};
// One line at the top of a post.
const TOP_NOTE = {
  'pool-under-pressure-5-tricks-to-stay-calm-and-play-better': [B('pool-events-december-2026-sevilla-hanoi-jacksonville-how-to-watch#sevilla-results'), 'Watch the pros handle pressure: Mezz Sevilla Open, Dec 5–7 →'],
};
// "Keep reading" at the end of every post: the hand-picked links when there are some, otherwise the 3 posts
// sharing the most title words (newest first on ties), plus today's aim challenge to keep people on the site.
const STOP = new Set('the a an and or of to in on for with how what why your you is are vs from at by it its this that pool billiards guide beginners explained beginner rules 2026 2027 tips'.split(' '));
const words = t => new Set(String(t).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 2 && !STOP.has(w)));
function readNext(slug) {
  const me = POSTS.find(p => p.slug === slug); if (!me) return [];
  const mine = words(me.title);
  return POSTS.filter(p => p.slug !== slug).map(p => { let n = 0; for (const w of words(p.title)) if (mine.has(w)) n++; return [p, n]; })
    .sort((a, b) => b[1] - a[1] || b[0].date.localeCompare(a[0].date)).slice(0, 3).map(([p]) => [`/blog/${p.slug}`, p.title + ' →']);
}
const relatedHtml = slug => {
  const r = RELATED[slug] || readNext(slug);
  return `<section class="sec" style="margin:16px 0"><h2>Keep reading</h2>${r.length ? `<ul class="seo-list">${r.map(([h, t]) => `<li><a href="${esc(h)}">${esc(t)}</a></li>`).join('')}</ul>` : ''}
    <p class="card" style="margin:12px 0 0;padding:10px 14px">🎯 <b>Before you go:</b> try <a href="/play/aim-trainer">today's 5-shot aim challenge</a>. Same shots for everyone; keep your daily streak going.</p></section>`;
};
const topNoteHtml = slug => { const t = TOP_NOTE[slug]; return t ? `<p class="card" style="margin:0 0 14px;padding:10px 14px;border:2px solid #c9a227;font-weight:700"><a href="${esc(t[0])}">${esc(t[1])}</a></p>` : ''; };

function load() {
  let files = [];
  try { files = fs.readdirSync(DIR).filter(f => f.endsWith('.json')); } catch { return []; }
  const out = [], seen = new Set();
  for (const f of files) {
    try {
      const a = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
      if (!/^[a-z0-9-]{2,80}$/.test(a.slug || '') || seen.has(a.slug)) continue;
      if (!a.title || !a.description || !a.body || !/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) continue;
      seen.add(a.slug);
      const sources = (Array.isArray(a.sources) ? a.sources : []).map(s => typeof s === 'string' ? { title: s, url: s } : { title: s?.title || s?.url, url: s?.url })
        .map(s => ({ title: String(s.title || ''), url: httpUrl(s.url) })).filter(s => s.url);
      out.push({ slug: a.slug, title: String(a.title), description: String(a.description), body: String(a.body), date: a.date, sources, image: httpUrl(a.image),
        youtubeId: validYoutubeId(a.youtubeId), youtubeTitle: String(a.youtubeTitle || a.title), youtubeCredit: String(a.youtubeCredit || '') });
    } catch (e) { console.warn(`Skipping bad blog file ${f}: ${e.message}`); }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

export const POSTS = load();

// "Learn pool" start-here hub (/learn-pool/, Grok list item 44): the beginner guides in a sensible order.
// [section title, intro, [[slug, one-line summary], ...]]. Slugs that don't exist are skipped. No affiliate links here.
const LEARN = [
  ['1. Rules and the basics', 'Start here: what the balls mean, how the main games work and how to behave at the table.', [
    ['pool-ball-numbers-and-colors-explained-solids-stripes-guide', 'Solids, stripes and the 8 ball in one minute.'],
    ['8-ball-rules-explained-beginners-guide-open-table-called-pockets', 'The rules of the game most people play first.'],
    ['8-ball-vs-9-ball-vs-10-ball-differences', 'How the three main games differ.'],
    ['how-to-rack-pool-balls-8-ball-9-ball-10-ball', 'Set up a tight, legal rack for each game.'],
    ['pool-fouls-explained-common-fouls-ball-in-hand', 'Common fouls and what ball in hand means.'],
    ['bar-pool-rules-house-rules-coin-operated-table-beginners-guide', 'House rules you will meet on a bar table.'],
    ['pool-etiquette-10-unwritten-rules', 'The unwritten rules every player should know.'],
    ['pool-terms-glossary-billiards-slang-for-beginners', 'Plain-English meanings of pool slang.'],
  ]],
  ['2. Aiming', 'How to see the shot and hit the right spot on the object ball.', [
    ['ghost-ball-aiming-pool-beginners-guide', 'The simplest aiming method for new players.'],
    ['how-to-shoot-cut-shots-in-pool-ghost-ball-beginners-guide', 'Make thin and thick cuts more often.'],
    ['pool-bank-shots-for-beginners-diamond-system', 'Bank shots and using the diamonds.'],
    ['kick-shots-in-pool-beginners-guide-mirror-method', 'Kick out of a snooker with the mirror method.'],
  ]],
  ['3. Stroke and cue ball control', 'A steady grip, bridge and stroke, then making the cue ball go where you want.', [
    ['how-to-hold-a-pool-cue-grip-hand-beginners-guide', 'A light, steady grip.'],
    ['how-to-build-a-solid-pool-bridge-and-stance', 'A solid bridge and a balanced stance.'],
    ['how-to-shoot-a-straight-pool-stroke-beginners-guide', 'Four steps and three drills for a straight stroke.'],
    ['pool-speed-control-how-hard-to-hit-cue-ball-beginners', 'How hard to hit the cue ball.'],
    ['pool-spin-explained-follow-draw-english-beginners', 'Follow, draw and English explained.'],
    ['pool-position-play-cue-ball-control-beginners', 'Leave yourself an easy next shot.'],
    ['how-to-break-in-pool-8-ball-9-ball-tips', 'A better break in 8-ball and 9-ball.'],
    ['pool-pre-shot-routine-play-more-consistent', 'Five steps to more consistent shots.'],
    ['5-solo-pool-drills-to-improve-fast', 'Twenty-minute practice drills you can do alone.'],
  ]],
  ['4. Equipment', 'Cues, tips, tables and keeping them in good shape.', [
    ['how-to-choose-your-first-pool-cue', 'Weight, tip and budget for a first cue.'],
    ['pool-cue-tips-explained-soft-medium-hard-nickel-dime', 'Soft, medium or hard tip: what changes.'],
    ['how-to-care-for-your-pool-cue-chalk-tip-storage', 'Chalk, tip and storage care.'],
    ['how-to-use-a-mechanical-bridge-pool-rake-beginners-guide', 'When and how to use the rake.'],
    ['pool-table-sizes-explained-7-8-9-foot', '7, 8 and 9-foot tables compared.'],
    ['buying-a-home-pool-table-size-room-cloth-slate-beginners-guide', 'Room size, cloth and slate for a home table.'],
    ['how-to-clean-a-pool-table-cloth-rails-balls-care-guide', 'Clean the cloth, rails and balls.'],
  ]],
  ['5. History and the pros', 'Where the game came from and who to watch.', [
    ['history-of-pool-and-billiards-from-lawn-game-to-pro-tour', 'From a lawn game to the pro tour.'],
    ['pool-vs-snooker-vs-carom-billiards-differences-explained', 'Pool, snooker and carom side by side.'],
    ['efren-reyes-the-magician-pool-legend-beginners-guide', 'Why Efren Reyes is called the Magician.'],
  ]],
];
export const LEARN_PATH = '/learn-pool/';
export function learnPoolPage(cfg) {
  const bySlug = new Map(POSTS.map(p => [p.slug, p]));
  const secs = LEARN.map(([h, intro, items]) => [h, intro, items.filter(([s]) => bySlug.has(s))]).filter(([, , items]) => items.length);
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/blog/">Blog</a> <span>/</span> <span>Learn pool</span></nav>
  <div class="pagehead"><h1>Learn Pool: Start Here</h1><p>New to pool? Read these beginner guides in order: rules first, then aiming, stroke, equipment and a little history.</p></div>
  ${secs.map(([h, intro, items]) => `<section class="sec" style="margin:18px 0"><h2>${esc(h)}</h2><p class="muted">${esc(intro)}</p><ol class="seo-list">${items.map(([s, line]) => `<li><a href="/blog/${s}"><b>${esc(bySlug.get(s).title)}</b></a><br><span class="muted">${esc(line)}</span></li>`).join('')}</ol></section>`).join('')}
  <p style="margin-top:18px"><a href="/guides/">More pool guides →</a> · <a href="/blog/">All blog posts →</a></p>${FUNNEL}`;
  const ld = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Learn pool: beginner guides in order', itemListElement: secs.flatMap(([, , items]) => items).map(([s], i) => ({ '@type': 'ListItem', position: i + 1, url: `${cfg.publicUrl}/blog/${s}`, name: bySlug.get(s).title })) };
  return layout(cfg, { title: 'Learn Pool: Beginner Guides in Order | Billiard Action Time', description: 'New to pool? Start here: our beginner guides in order, from rules and aiming to stroke, cue ball control, equipment and pool history.', path: LEARN_PATH, body, jsonld: [ld] });
}

export function blogIndexPage(cfg) {
  const list = POSTS.length ? `<ul class="seo-list" style="list-style:none;padding:0;display:grid;gap:18px">${POSTS.map(p => `<li class="card" style="padding:14px 18px">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" style="max-width:100%;border-radius:8px;margin-bottom:8px">` : ''}<a href="/blog/${p.slug}"><b style="font-size:20px">${esc(p.title)}</b></a><br><small class="muted">${niceDate(p.date)}</small><br><span class="muted">${esc(p.description)}</span></li>`).join('')}</ul>` : '<p class="muted">No posts yet. Check back soon.</p>';
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <span>Blog</span></nav>
  <div class="pagehead"><h1>Pool News &amp; Blog</h1><p>Pool news, tournament recaps and stories from Billiard Action Time. Newest first.</p></div>
  <p class="card" style="margin:0 0 14px;padding:10px 14px;border:2px solid #c9a227;font-weight:700"><a href="${LEARN_PATH}">New to pool? Start here: our beginner guides in order →</a></p>${featuredVideoHtml()}${list}
  <p style="margin-top:18px"><a href="/guides/">Pool guides →</a> · <a href="/this-weekend/">Tournaments this weekend →</a></p>`;
  return layout(cfg, { title: 'Pool News & Blog | Billiard Action Time', description: 'Pool news, tournament recaps and stories from Billiard Action Time.', path: '/blog/', body,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Blog', name: 'Billiard Action Time Blog', url: `${cfg.publicUrl}/blog/`, blogPost: POSTS.slice(0, 20).map(p => ({ '@type': 'BlogPosting', headline: p.title, url: `${cfg.publicUrl}/blog/${p.slug}`, datePublished: p.date })) }] });
}

export function blogPostPage(cfg, slug) {
  const p = POSTS.find(x => x.slug === slug);
  if (!p) return null;
  const url = `${cfg.publicUrl}/blog/${p.slug}`;
  const others = POSTS.filter(x => x.slug !== slug).slice(0, 4);
  // "<!--youtube-->" in the body places the video there (with a See all videos link); otherwise it goes after the body.
  const hasVid = !!youtubeEmbedHtml(p.youtubeId);
  const inline = hasVid && p.body.includes(VIDEO_MARK);
  const video = !hasVid ? '' : inline
    ? `<section class="yt-inline" style="margin:18px 0"><h3 style="margin:0 0 4px">${esc(p.youtubeTitle)}</h3>${youtubeEmbedHtml(p.youtubeId, p.youtubeTitle, p.youtubeCredit)}<p style="margin:4px 0 0"><a href="${YOUTUBE_OUT}" target="_blank" rel="noopener"><b>See all videos →</b></a></p></section>`
    : youtubeEmbedHtml(p.youtubeId, p.youtubeTitle, p.youtubeCredit);
  const src = p.sources.length ? `<h2>Sources</h2><ul>${p.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener nofollow">${esc(s.title)}</a></li>`).join('')}</ul>` : '';
  const amz = linkAmazonWords(p.body, cfg.amazonTag);   // Amazon word links (src/amazonlinks.js)
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/blog/">Blog</a> <span>/</span> <span>${esc(p.title)}</span></nav>
  <article class="card guide"><h1>${esc(p.title)}</h1>
  <p class="guide-meta"><span>${niceDate(p.date)}</span><span>By Billiard Action Time</span></p>
  ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" style="max-width:100%;border-radius:8px;margin:0 0 14px">` : ''}${topNoteHtml(p.slug)}${withAds(cfg, inlineVideosHtml(inline ? amz.html.replace(VIDEO_MARK, () => video) : amz.html.replace(VIDEO_MARK, '')))}${amz.added ? DISCLOSURE : ''}${p.slug === 'mosconi-cup-2026-teams-usa-vs-europe-lineups' ? mosconiPickCardHtml() : ''}${inline ? '' : video}${relatedHtml(p.slug)}${FUNNEL}${src}${youtubeShortsHtml()}${youtubeCtaHtml()}${shareStrip(cfg, `/blog/${p.slug}`, p.title, p.title)}</article>
  <p class="card" style="margin:16px 0 0;padding:12px 16px;border:2px solid #c9a227;font-weight:700">🎱 Think you know pool? <a href="/quizzes/pool-trivia-true-or-false">Take the 15-question true-or-false quiz →</a></p>
  ${others.length ? `<section class="sec seo-sec"><h2>More from the blog</h2><div class="guide-next">${others.map(x => `<a href="/blog/${x.slug}"><small>${niceDate(x.date)}</small><b>${esc(x.title)}</b></a>`).join('')}</div><p style="margin-top:12px"><a href="/blog/">All posts →</a></p></section>` : ''}`;
  const ld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description, url, datePublished: p.date, dateModified: p.date, ...(p.image ? { image: p.image } : {}),
    publisher: { '@type': 'Organization', name: 'Billiard Action Time', logo: { '@type': 'ImageObject', url: cfg.publicUrl + '/icons/icon-512.png' } }, author: { '@type': 'Organization', name: 'Billiard Action Time' } };
  let out = layout(cfg, { title: `${p.title} | Billiard Action Time`, description: p.description, path: `/blog/${p.slug}`, body, jsonld: [ld], ogImage: p.image || undefined });
  out = out.replace('<meta property="og:type" content="website">', `<meta property="og:type" content="article"><meta property="article:published_time" content="${p.date}">`);
  if (p.image) out = out.replace(/<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">/, '');
  return out;
}
