// Blog / news section (/blog/). One JSON file per post in content/blog/ -- see AUTOMATION.md.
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
const relatedHtml = slug => { const r = RELATED[slug]; return r ? `<section class="sec" style="margin:16px 0"><h2>Keep reading</h2><ul class="seo-list">${r.map(([h, t]) => `<li><a href="${esc(h)}">${esc(t)}</a></li>`).join('')}</ul></section>` : ''; };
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

export function blogIndexPage(cfg) {
  const list = POSTS.length ? `<ul class="seo-list" style="list-style:none;padding:0;display:grid;gap:18px">${POSTS.map(p => `<li class="card" style="padding:14px 18px">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" style="max-width:100%;border-radius:8px;margin-bottom:8px">` : ''}<a href="/blog/${p.slug}"><b style="font-size:20px">${esc(p.title)}</b></a><br><small class="muted">${niceDate(p.date)}</small><br><span class="muted">${esc(p.description)}</span></li>`).join('')}</ul>` : '<p class="muted">No posts yet. Check back soon.</p>';
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <span>Blog</span></nav>
  <div class="pagehead"><h1>Pool News &amp; Blog</h1><p>Pool news, tournament recaps and stories from Billiard Action Time. Newest first.</p></div>${featuredVideoHtml()}${list}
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
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/blog/">Blog</a> <span>/</span> <span>${esc(p.title)}</span></nav>
  <article class="card guide"><h1>${esc(p.title)}</h1>
  <p class="guide-meta"><span>${niceDate(p.date)}</span><span>By Billiard Action Time</span></p>
  ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.title)}" style="max-width:100%;border-radius:8px;margin:0 0 14px">` : ''}${topNoteHtml(p.slug)}${inlineVideosHtml(inline ? p.body.replace(VIDEO_MARK, () => video) : p.body.replace(VIDEO_MARK, ''))}${p.slug === 'mosconi-cup-2026-teams-usa-vs-europe-lineups' ? mosconiPickCardHtml() : ''}${inline ? '' : video}${relatedHtml(p.slug)}${FUNNEL}${src}${youtubeShortsHtml()}${youtubeCtaHtml()}${shareStrip(cfg, `/blog/${p.slug}`, p.title, p.title)}</article>
  ${others.length ? `<section class="sec seo-sec"><h2>More from the blog</h2><div class="guide-next">${others.map(x => `<a href="/blog/${x.slug}"><small>${niceDate(x.date)}</small><b>${esc(x.title)}</b></a>`).join('')}</div><p style="margin-top:12px"><a href="/blog/">All posts →</a></p></section>` : ''}`;
  const ld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description, url, datePublished: p.date, dateModified: p.date, ...(p.image ? { image: p.image } : {}),
    publisher: { '@type': 'Organization', name: 'Billiard Action Time', logo: { '@type': 'ImageObject', url: cfg.publicUrl + '/icons/icon-512.png' } }, author: { '@type': 'Organization', name: 'Billiard Action Time' } };
  let out = layout(cfg, { title: `${p.title} | Billiard Action Time`, description: p.description, path: `/blog/${p.slug}`, body, jsonld: [ld], ogImage: p.image || undefined });
  out = out.replace('<meta property="og:type" content="website">', `<meta property="og:type" content="article"><meta property="article:published_time" content="${p.date}">`);
  if (p.image) out = out.replace(/<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">/, '');
  return out;
}
